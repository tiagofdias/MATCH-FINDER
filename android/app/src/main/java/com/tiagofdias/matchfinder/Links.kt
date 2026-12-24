package com.tiagofdias.matchfinder

import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.CalendarContract
import android.widget.Toast

/** Everything that leaves the app: channels, the browser, the calendar and the share menu. */
object Links {
    private fun start(context: Context, intent: Intent, words: Words) {
        try { context.startActivity(intent) } catch (_: Exception) {
            Toast.makeText(context, words.say("Nenhuma aplicação abre isto.", "No app can open this."), Toast.LENGTH_LONG).show()
        }
    }

    fun open(context: Context, url: String, words: Words) = start(context, Intent(Intent.ACTION_VIEW, Uri.parse(url)), words)

    /** Offers the apps that can play a channel: the channel's own app, YouTube or a compatible one, or a browser. */
    fun watch(context: Context, url: String, words: Words) {
        val pm = context.packageManager
        val probes = buildList {
            Regex("^https?://(?:(?:www\\.|m\\.)?youtube\\.com|youtu\\.be)/?(.*)$").find(url)?.let { add("vnd.youtube://" + it.groupValues[1]) }
            add(url)
        }.map { Intent(Intent.ACTION_VIEW, Uri.parse(it)).addCategory(Intent.CATEGORY_BROWSABLE) }
        val apps = probes.flatMap { probe ->
            pm.queryIntentActivities(probe, 0).map { it.loadLabel(pm).toString() to Intent(probe).setPackage(it.activityInfo.packageName) }
        }.distinctBy { it.second.`package` }
        when (apps.size) {
            0 -> open(context, url, words)
            1 -> start(context, apps[0].second, words)
            else -> AlertDialog.Builder(context, android.R.style.Theme_Material_Light_Dialog_Alert).setTitle(words.say("Abrir com", "Open with"))
                .setItems(apps.map { it.first }.toTypedArray()) { _, i -> start(context, apps[i].second, words) }
                .setNegativeButton(words.say("Cancelar", "Cancel"), null).show()
        }
    }

    private fun Match.line(words: Words) = "${words.team(home)} – ${words.team(away)}"
    private fun Match.where() = channels.joinToString(", ") { Channels.name(it) }

    fun calendar(context: Context, match: Match, words: Words) = start(
        context,
        Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, match.start.toEpochMilli())
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (match.start + Match.GAME).toEpochMilli())
            .putExtra(CalendarContract.Events.TITLE, match.line(words)).putExtra(CalendarContract.Events.EVENT_LOCATION, match.where())
            .putExtra(CalendarContract.Events.DESCRIPTION, words.competition(match.competition)),
        words,
    )

    fun share(context: Context, text: String, words: Words) =
        start(context, Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null), words)

    fun share(context: Context, match: Match, whenText: String, words: Words) = share(context, "${match.line(words)}\n$whenText\n${match.where()}\n${Files.SITE}", words)
}
