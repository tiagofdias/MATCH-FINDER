package com.tiagofdias.matchfinder

import android.app.Application
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class AppModel(app: Application) : AndroidViewModel(app) {
    private val store = ChoiceStore(app)
    private val files = Files(app)
    private val data = WordData(app)

    var choices by mutableStateOf(store.load()); private set
    var guide by mutableStateOf<Guide?>(null); private set
    var news by mutableStateOf<List<Article>?>(null); private set
    var papers by mutableStateOf<Map<LocalDate, List<Paper>>?>(null); private set
    var refreshing by mutableStateOf(false); private set
    /** The last download failed, so what is on screen is the copy saved on the phone (or nothing). */
    var offline by mutableStateOf(false); private set
    /** A version newer than this one, also when the person chose to leave it for later. */
    var newest by mutableStateOf<Update?>(null); private set
    private var skipped by mutableStateOf(0)
    val update by derivedStateOf { newest?.takeIf { it.versionCode > skipped } }
    var now by mutableStateOf(Instant.now())
    val zone: ZoneId get() = ZoneId.systemDefault()
    val words by derivedStateOf { Words(choices.portuguese, data, guide?.competitionNames.orEmpty()) }
    val matches by derivedStateOf { guide?.matches.orEmpty().filterNot { it.isOver(now) } }
    val followed by derivedStateOf { matches.filter { choices.follows(it) } }
    private var loadedAt: Instant = Instant.EPOCH
    private var job: Job? = null

    init {
        skipped = store.skippedVersion
        Reminders.createChannel(app, words)
        viewModelScope.launch { readSaved(); refresh() }
        Reminders.keepFresh(app)
    }

    private suspend fun readSaved() {
        read("matches.json") { files.saved(it) }
        read("news.json") { files.saved(it) }
        read("newspapers.json") { files.saved(it) }
    }

    private suspend fun read(name: String, source: suspend (String) -> String?): Boolean = try {
        val text = source(name)
        if (text != null) when (name) {
            "matches.json" -> guide = withContext(Dispatchers.Default) { parseGuide(text) }
            "news.json" -> news = withContext(Dispatchers.Default) { parseNews(text) }
            else -> papers = withContext(Dispatchers.Default) { parsePapers(text, data.catalog) }
        }
        text != null
    } catch (e: CancellationException) { throw e } catch (_: Exception) { false }

    fun refresh() {
        if (job?.isActive == true) return
        refreshing = true
        job = viewModelScope.launch {
            try {
                val ok = coroutineScope {
                    listOf("matches.json", "news.json", "newspapers.json").map { name ->
                        async { var fresh = ""; read(name) { files.download(it).also { text -> fresh = text } }.also { if (it) files.save(name, fresh) } }
                    }.map { it.await() }
                }
                offline = !ok[0]
                now = Instant.now()
                if (ok[0]) loadedAt = now
                syncReminders()
                checkForUpdate()
            } finally { refreshing = false }
        }
    }

    /** Called when the app comes back to the screen. */
    fun resume() {
        now = Instant.now()
        if (Duration.between(loadedAt, now) > Duration.ofMinutes(5)) refresh()
    }

    private suspend fun checkForUpdate() {
        val latest = runCatching { JSONObject(files.download("app-version.json")) }.getOrNull() ?: return
        val code = latest.optInt("versionCode")
        val url = latest.optString("apkUrl")
        newest = if (code > BuildConfig.VERSION_CODE && (url.startsWith("https://") || url.startsWith(Files.source))) Update(code, url) else null
    }

    fun skipUpdate() { newest?.let { skipped = it.versionCode; store.skippedVersion = skipped } }
    fun installUpdate() {
        val wanted = newest ?: return
        skipped = 0 // From the settings: shows the notice again, with how the download is going.
        viewModelScope.launch { Updates.install(getApplication(), wanted) }
    }

    fun toggle(team: String) = change(choices.toggle(team))
    fun toggleAlert(match: Match) = change(choices.toggleAlert(match, guide?.matches.orEmpty()))
    /** The game of the notification that was tapped, until the screen shows it. */
    var tapped by mutableStateOf<Int?>(null)
    fun change(next: Choices) {
        choices = next
        store.save(next)
        Reminders.createChannel(getApplication(), words)
        syncReminders()
    }
    private fun syncReminders() { guide?.let { Reminders.sync(getApplication(), it.matches, choices, words, store) } }
}
