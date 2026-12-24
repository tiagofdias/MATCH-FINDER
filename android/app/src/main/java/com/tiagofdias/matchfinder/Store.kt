package com.tiagofdias.matchfinder

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/** What the person follows and prefers. Stays on the phone. */
data class Choices(
    val clubs: Set<String> = emptySet(), val nations: Set<String> = emptySet(),
    val portuguese: Boolean = true, val textScale: Float = 1f, val reminders: Boolean = true,
) {
    val teams get() = clubs + nations
    private val keys by lazy { teams.map(::fold).toSet() }
    fun follows(team: String) = fold(team) in keys
    fun follows(match: Match) = follows(match.home) || follows(match.away)
    fun toggle(team: String): Choices {
        val same = { other: String -> fold(other) == fold(team) }
        return when {
            follows(team) -> copy(clubs = clubs.filterNot(same).toSet(), nations = nations.filterNot(same).toSet())
            Nations.has(team) -> copy(nations = nations + team)
            else -> copy(clubs = clubs + team)
        }
    }
}

class ChoiceStore(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("choices", Context.MODE_PRIVATE)
    fun load() = Choices(
        clubs = prefs.getStringSet("clubs", null).orEmpty().toSortedSet(), nations = prefs.getStringSet("nations", null).orEmpty().toSortedSet(),
        portuguese = prefs.getBoolean("portuguese", Locale.getDefault().language == "pt"),
        textScale = prefs.getFloat("textScale", 1f), reminders = prefs.getBoolean("reminders", true),
    )
    fun save(c: Choices) = prefs.edit {
        putStringSet("clubs", c.clubs); putStringSet("nations", c.nations)
        putBoolean("portuguese", c.portuguese); putFloat("textScale", c.textScale); putBoolean("reminders", c.reminders)
    }
    /** Reminders set on the last sync, so that games no longer followed can be cancelled. */
    var scheduled: Set<String>
        get() = prefs.getStringSet("scheduled", null).orEmpty()
        set(value) = prefs.edit { putStringSet("scheduled", value) }
    var skippedVersion: Int
        get() = prefs.getInt("skippedVersion", 0)
        set(value) = prefs.edit { putInt("skippedVersion", value) }
}

/** The files the website publishes. The last copy of each stays on the phone for when there is no internet. */
class Files(context: Context, private val base: String = source) {
    private val folder = File(context.filesDir, "site").apply { mkdirs() }

    suspend fun saved(name: String): String? = withContext(Dispatchers.IO) { runCatching { File(folder, name).readText() }.getOrNull() }

    suspend fun save(name: String, text: String) = withContext(Dispatchers.IO) {
        val part = File(folder, "$name.part")
        part.writeText(text)
        part.renameTo(File(folder, name))
        Unit
    }

    suspend fun download(name: String): String = withContext(Dispatchers.IO) {
        val connection = URL("$base$name?t=${System.currentTimeMillis() / 60000}").openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15000
            connection.readTimeout = 30000
            check(connection.responseCode == 200) { "HTTP ${connection.responseCode}" }
            connection.inputStream.bufferedReader().use { it.readText() }
        } finally { connection.disconnect() }
    }

    companion object {
        const val SITE = "https://tiagofdias.github.io/MATCH-FINDER/"
        /** Where the data comes from; tests point it elsewhere. */
        var source = SITE
    }
}
