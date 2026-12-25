package com.tiagofdias.matchfinder

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.IntentCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

data class Update(val versionCode: Int, val url: String)

/**
 * Downloads a new version and hands it to Android, which asks the person to confirm.
 * Android itself refuses a file that is damaged, or signed with a key other than this app's.
 */
object Updates {
    sealed interface Step {
        data object Ready : Step
        data class Downloading(val percent: Int) : Step
        data object Failed : Step
    }

    var step by mutableStateOf<Step>(Step.Ready)

    suspend fun install(context: Context, update: Update) {
        if (step is Step.Downloading) return
        step = Step.Downloading(0)
        val file = File(context.cacheDir, "update.apk")
        step = try {
            withContext(Dispatchers.IO) { download(update.url, file); hand(context, file) }
            Step.Ready
        } catch (e: CancellationException) { step = Step.Ready; throw e } catch (_: Exception) { Step.Failed } finally { file.delete() }
    }

    private suspend fun download(url: String, file: File) = withContext(Dispatchers.IO) {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15000
            connection.readTimeout = 30000
            check(connection.responseCode == 200) { "HTTP ${connection.responseCode}" }
            val size = connection.contentLengthLong
            var done = 0L
            file.outputStream().use { out ->
                connection.inputStream.use { input ->
                    val part = ByteArray(32 * 1024)
                    while (true) {
                        ensureActive()
                        val n = input.read(part)
                        if (n < 0) break
                        out.write(part, 0, n)
                        done += n
                        if (size > 0) step = Step.Downloading((done * 100 / size).toInt())
                    }
                }
            }
            check(size <= 0 || done == size) { "Incomplete download" }
        } finally { connection.disconnect() }
    }

    private fun hand(context: Context, file: File) {
        val installer = context.packageManager.packageInstaller
        for (old in installer.mySessions) runCatching { installer.abandonSession(old.sessionId) }
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(context.packageName)
        params.setSize(file.length())
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("app", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out) }; session.fsync(out) }
            // Android adds its answer to this intent, so it has to be changeable.
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            session.commit(PendingIntent.getBroadcast(context, id, Intent(context, UpdateReceiver::class.java), flags).intentSender)
        }
    }
}

/** What Android says about the installation: first that the person has to confirm, then how it went. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                try { context.startActivity(confirm!!.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) { Updates.step = Updates.Step.Failed }
            }
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> Updates.step = Updates.Step.Ready
            else -> Updates.step = Updates.Step.Failed
        }
    }
}
