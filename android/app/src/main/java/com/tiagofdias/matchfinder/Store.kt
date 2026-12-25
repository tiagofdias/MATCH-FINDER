package com.tiagofdias.matchfinder

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/** The parts of a club someone follows. No sports and a null mean everything. */
data class Scope(val sports: Set<String> = emptySet(), val women: Boolean? = null, val youth: Boolean? = null) {
    // The guide says "Hóquei" where the news says "Hóquei em Patins".
    fun hasSport(sport: String) = sports.isEmpty() || sportKey(sport) in sports
    fun has(match: Match) = hasSport(match.sport) && (women == null || women == match.women) && (youth == null || youth == (match.squad != null))

    companion object {
        fun sportKey(sport: String) = if (sport == "Hóquei em Patins") "Hóquei" else sport
        private val CLUB_SPORTS = listOf("Futebol", "Futsal", "Basquetebol", "Andebol", "Voleibol", "Hóquei")
        private val US_LEAGUE = Regex("\\b(NBA|NFL|NHL)\\b")

        /** The sports to offer for a team, or none when it has a single team, as in the NBA. */
        fun sportsFor(team: String, matches: List<Match>, chosen: Scope): List<String> {
            val games = matches.filter { fold(it.home) == fold(team) || fold(it.away) == fold(team) }
            if (games.isNotEmpty() && games.all { US_LEAGUE.containsMatchIn(it.competition.orEmpty()) }) return emptyList()
            return (CLUB_SPORTS + games.map { sportKey(it.sport) } + chosen.sports).distinct()
        }
    }
}

/** Which games to list, by where they are shown. */
enum class Show { All, Mine, Free }

/** What the person follows and prefers. Stays on the phone. */
data class Choices(
    val clubs: Set<String> = emptySet(), val nations: Set<String> = emptySet(),
    val portuguese: Boolean = true, val textScale: Float = 1f, val reminders: Boolean = true,
    /** By folded team name; a team followed whole has none. */
    val scopes: Map<String, Scope> = emptyMap(),
    val show: Show = Show.All,
    /** The pay channels at home, from [Channels.PAY]. */
    val channels: Set<String> = emptySet(),
    /** How many minutes before the start a reminder comes. */
    val minutesBefore: Int = 0,
    /** Games, by id, with a reminder switched on or off by hand. The others follow the teams. */
    val alerts: Map<Int, Boolean> = emptyMap(),
) {
    val teams get() = clubs + nations
    private val keys by lazy { teams.map(::fold).toSet() }
    fun follows(team: String) = fold(team) in keys
    fun scope(team: String) = scopes[fold(team)] ?: Scope()
    fun withScope(team: String, scope: Scope) = copy(scopes = if (scope == Scope()) scopes - fold(team) else scopes + (fold(team) to scope))
    /** The team is followed, and this game is one of the parts of the club that were chosen. */
    fun follows(team: String, match: Match) = follows(team) && scope(team).has(match)
    fun follows(match: Match) = follows(match.home, match) || follows(match.away, match)
    fun reminds(match: Match) = alerts[match.id] ?: (reminders && follows(match))
    /** Switches one game's reminder. Forgets the choices about games that are no longer in [listed]. */
    fun toggleAlert(match: Match, listed: List<Match>): Choices {
        val on = !reminds(match)
        val known = listed.map { it.id }.toSet()
        val others = alerts.filterKeys { it in known && it != match.id }
        return copy(alerts = if (on == (reminders && follows(match))) others else others + (match.id to on))
    }
    fun follows(story: Article) = teams.any { story.isAbout(listOf(it)) && story.fits(scope(it)) }
    fun toggle(team: String): Choices {
        val same = { other: String -> fold(other) == fold(team) }
        return when {
            follows(team) -> copy(clubs = clubs.filterNot(same).toSet(), nations = nations.filterNot(same).toSet(), scopes = scopes - fold(team))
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
        scopes = runCatching { readScopes(prefs.getString("scopes", null)) }.getOrDefault(emptyMap()),
        show = Show.entries.find { it.name == prefs.getString("show", null) } ?: Show.All,
        channels = prefs.getStringSet("channels", null).orEmpty().toSet(), minutesBefore = prefs.getInt("minutesBefore", 0),
        alerts = prefs.getStringSet("alertsOn", null).orEmpty().associate { it.toInt() to true } + prefs.getStringSet("alertsOff", null).orEmpty().associate { it.toInt() to false },
    )
    fun save(c: Choices) = prefs.edit {
        putStringSet("clubs", c.clubs); putStringSet("nations", c.nations)
        putBoolean("portuguese", c.portuguese); putFloat("textScale", c.textScale); putBoolean("reminders", c.reminders)
        putString("show", c.show.name); putStringSet("channels", c.channels); putInt("minutesBefore", c.minutesBefore)
        putStringSet("alertsOn", c.alerts.filterValues { it }.keys.map { "$it" }.toSet()); putStringSet("alertsOff", c.alerts.filterValues { !it }.keys.map { "$it" }.toSet())
        putString("scopes", JSONObject(c.scopes.mapValues { (_, s) -> JSONObject().put("sports", JSONArray(s.sports)).putOpt("women", s.women).putOpt("youth", s.youth) }).toString())
    }
    private fun readScopes(json: String?): Map<String, Scope> {
        val saved = JSONObject(json ?: return emptyMap())
        fun JSONObject.choice(key: String) = if (has(key)) getBoolean(key) else null
        return saved.keys().asSequence().associateWith { team ->
            val s = saved.getJSONObject(team)
            val sports = s.getJSONArray("sports")
            Scope((0 until sports.length()).map(sports::getString).toSet(), s.choice("women"), s.choice("youth"))
        }
    }
    /** Reminders set on the last sync, so that games no longer followed can be cancelled. */
    var scheduled: Set<String>
        get() = prefs.getStringSet("scheduled", null).orEmpty()
        set(value) = prefs.edit { putStringSet("scheduled", value) }
    /** Reminders already given, as "id@start", so that one given early does not come again at the start. */
    var shown: Set<String>
        get() = prefs.getStringSet("shown", null).orEmpty()
        set(value) = prefs.edit { putStringSet("shown", value) }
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
        var source: String = BuildConfig.SOURCE
    }
}
