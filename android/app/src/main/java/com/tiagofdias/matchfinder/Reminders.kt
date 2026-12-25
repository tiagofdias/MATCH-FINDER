package com.tiagofdias.matchfinder

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/** One phone notification for each game of a followed team, and each game chosen by hand, also with the app closed. */
object Reminders {
    private const val CHANNEL = "games"

    fun createChannel(context: Context, words: Words) {
        val channel = NotificationChannel(CHANNEL, words.say("Lembretes de jogos", "Game reminders"), NotificationManager.IMPORTANCE_HIGH)
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    /** Sets a reminder for every wanted game to come and cancels the ones no longer wanted. */
    fun sync(context: Context, matches: List<Match>, choices: Choices, words: Words, store: ChoiceStore = ChoiceStore(context), now: Instant = Instant.now()) {
        fun key(m: Match) = "${m.id}@${m.start.toEpochMilli()}"
        val given = store.shown.intersect(matches.map(::key).toSet())
        store.shown = given
        val wanted = matches.filter { it.start > now && choices.reminds(it) && key(it) !in given }
        val alarms = context.getSystemService(AlarmManager::class.java)
        val ids = wanted.map { it.id.toString() }.toSet()
        for (old in store.scheduled - ids) alarms.cancel(pending(context, old.toInt(), Intent(context, ReminderReceiver::class.java)))
        for (m in wanted) {
            val home = words.team(m.home)
            val away = words.team(m.away)
            // Too late to warn early, as for a game chosen minutes before it starts: warn at the start.
            val at = (m.start - Duration.ofMinutes(choices.minutesBefore.toLong())).let { if (it > now) it else m.start }
            val starts = if (at == m.start) words.say("Começa agora", "Starting now") else words.say("Começa às ", "Starts at ") + words.time(m.start, ZoneId.systemDefault())
            val intent = Intent(context, ReminderReceiver::class.java).putExtra("id", m.id).putExtra("key", key(m))
                .putExtra("title", "$home – $away")
                .putExtra("text", starts + ": " + m.channels.joinToString(", ") { Channels.name(it) })
                .putExtra("url", m.channels.filter { Channels.isFree(it, m) }.firstNotNullOfOrNull { Channels.url(it, m) })
                .putExtra("watch", words.say("Ver em direto", "Watch live"))
            val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
            if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toEpochMilli(), pending(context, m.id, intent))
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toEpochMilli(), pending(context, m.id, intent))
        }
        store.scheduled = ids
    }

    private fun pending(context: Context, id: Int, intent: Intent) =
        PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun show(context: Context, intent: Intent) {
        val id = intent.getIntExtra("id", 0)
        intent.getStringExtra("key")?.let { key -> ChoiceStore(context).run { shown = shown + key } }
        val open = PendingIntent.getActivity(context, id, Intent(context, MainActivity::class.java).putExtra(MainActivity.GAME, id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_notification).setColor(0xFF1D2550.toInt())
            .setContentTitle(intent.getStringExtra("title")).setContentText(intent.getStringExtra("text"))
            .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setContentIntent(open)
        intent.getStringExtra("url")?.let {
            val watch = PendingIntent.getActivity(context, id, Intent(Intent.ACTION_VIEW, Uri.parse(it)), PendingIntent.FLAG_IMMUTABLE)
            notification.addAction(0, intent.getStringExtra("watch"), watch)
        }
        val manager = NotificationManagerCompat.from(context)
        if (manager.areNotificationsEnabled()) try { manager.notify(id, notification.build()) } catch (_: SecurityException) {}
    }

    /** Fetches new games a few times a day, so reminders are right even when the app is not opened. */
    fun keepFresh(context: Context) {
        val work = PeriodicWorkRequestBuilder<RefreshWorker>(6, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).setInitialDelay(Duration.ofHours(1)).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("refresh", ExistingPeriodicWorkPolicy.KEEP, work)
    }

    suspend fun syncFromSaved(context: Context) {
        val guide = Files(context).saved("matches.json")?.let { runCatching { parseGuide(it) }.getOrNull() } ?: return
        val choices = ChoiceStore(context).load()
        sync(context, guide.matches, choices, Words(choices.portuguese, WordData(context), guide.competitionNames))
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = Reminders.show(context, intent)
}

/** Android forgets alarms when the phone restarts. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = goAsync()
        CoroutineScope(Dispatchers.Default).launch { try { Reminders.syncFromSaved(context.applicationContext) } finally { result.finish() } }
    }
}

class RefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try {
        val files = Files(applicationContext)
        val text = files.download("matches.json")
        parseGuide(text) // A broken download must not replace the good copy.
        files.save("matches.json", text)
        Reminders.syncFromSaved(applicationContext)
        Result.success()
    } catch (_: Exception) { Result.retry() }
}
