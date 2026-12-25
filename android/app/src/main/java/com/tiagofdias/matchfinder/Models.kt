package com.tiagofdias.matchfinder

import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

data class Match(
    val id: Int, val home: String, val away: String, val start: Instant, val channels: List<String>,
    val competition: String?, val sport: String, val women: Boolean, val squad: String?,
    val broadcastTime: Boolean, val streamUrl: String?, val channelUrls: Map<String, String>,
    val sources: List<Pair<String, String>>, val fixtureUrl: String?,
    val freeChannels: Set<String> = emptySet(), // Pay broadcasters that show this one game for free.
) {
    fun isLive(now: Instant) = now >= start && now < start + GAME
    fun isOver(now: Instant) = now >= start + GAME
    fun day(zone: ZoneId): LocalDate = start.atZone(zone).toLocalDate()

    companion object { val GAME: Duration = Duration.ofHours(2) }
}

data class Article(
    val id: String, val title: String, val snippet: String, val link: String, val published: Instant,
    val source: String, val sport: String, val image: String?, val paragraphs: List<String>,
)

data class Paper(val name: String, val slug: String, val image: String?, val large: String?, val date: LocalDate, val country: String, val sports: Boolean)

data class Guide(val matches: List<Match>, val updated: Instant?, val competitionNames: Map<String, String>)

private fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key).trim().ifEmpty { null }
private fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
private fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }.filter { it.isNotBlank() }
private fun JSONObject?.texts(): Map<String, String> = this?.keys()?.asSequence()?.mapNotNull { k -> text(k)?.let { k to it } }?.toMap().orEmpty()
private fun instant(value: String?): Instant? = value?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() ?: runCatching { Instant.parse(it) }.getOrNull() }
private fun web(url: String?) = url?.takeIf { it.startsWith("https://") || it.startsWith("http://") }

/** matches.json. Only games with a known sport and a time that can be trusted, like the website. */
fun parseGuide(json: String): Guide {
    val root = JSONObject(json)
    val list = root.optJSONArray("groups").objects().flatMap { it.optJSONArray("matches").objects() }.mapNotNull { m ->
        val start = instant(m.text("kickoff_time")) ?: return@mapNotNull null
        val home = m.text("home_team") ?: return@mapNotNull null
        val away = m.text("away_team") ?: return@mapNotNull null
        val sport = m.text("sport") ?: return@mapNotNull null
        val gender = m.text("gender")
        val broadcast = m.text("time_basis") == "broadcast"
        val fixture = web(m.text("kickoff_source_url"))
        val trusted = broadcast || (m.optBoolean("kickoff_verified") && fixture != null)
        if (!m.optBoolean("classification_verified") || !trusted || sport == "Por confirmar" || gender == "Por confirmar") return@mapNotNull null
        Match(
            id = m.optLong("id").toInt(), home = home, away = away, start = start,
            channels = m.optJSONArray("channels").strings().distinct(), competition = m.text("competition"), sport = sport,
            women = gender == "Feminino", squad = m.text("squad"), broadcastTime = broadcast, streamUrl = web(m.text("stream_url")),
            channelUrls = m.optJSONObject("broadcast_urls").texts().filterValues { web(it) != null },
            sources = m.optJSONArray("broadcast_evidence").objects().filter { it.text("status") == "accepted" }
                .mapNotNull { e -> web(e.text("source_url"))?.let { (e.text("source") ?: "") to it } }.distinctBy { it.second },
            fixtureUrl = fixture, freeChannels = m.optJSONObject("free_channels")?.keys()?.asSequence()?.toSet().orEmpty(),
        )
    }
    return Guide(mergeSameGames(list).sortedBy { it.start }, instant(root.text("last_update")), root.optJSONObject("competition_translations").texts())
}

/** The same game listed twice (two channels, two spellings) becomes one row with both channels. */
fun mergeSameGames(list: List<Match>): List<Match> {
    val out = mutableListOf<Match>()
    for (m in list) {
        val teams = setOf(clubKey(m.home), clubKey(m.away))
        if (teams.size < 2) continue
        val i = out.indexOfFirst {
            (it.fixtureUrl != null && it.fixtureUrl == m.fixtureUrl) ||
                ((it.fixtureUrl == null || m.fixtureUrl == null) && setOf(clubKey(it.home), clubKey(it.away)) == teams && it.sport == m.sport &&
                    it.women == m.women && it.squad == m.squad && Duration.between(it.start, m.start).abs() <= Duration.ofMinutes(90))
        }
        if (i < 0) { out += m; continue }
        val old = out[i]
        val best = if (old.broadcastTime && !m.broadcastTime) m else old // A confirmed kickoff beats a broadcast time.
        out[i] = best.copy(
            channels = (old.channels + m.channels).distinct(), streamUrl = m.streamUrl ?: old.streamUrl,
            channelUrls = old.channelUrls + m.channelUrls, sources = (old.sources + m.sources).distinctBy { it.second },
            freeChannels = old.freeChannels + m.freeChannels,
        )
    }
    return out
}

/** news.json */
fun parseNews(json: String): List<Article> = JSONArray(json).objects().mapNotNull { a ->
    val paragraphs = a.optJSONArray("paragraphs").strings()
    Article(
        id = a.text("id") ?: return@mapNotNull null, title = a.text("title") ?: return@mapNotNull null, snippet = a.text("snippet").orEmpty(),
        link = web(a.text("link")) ?: return@mapNotNull null, published = instant(a.text("pubDate")) ?: return@mapNotNull null,
        source = a.text("source").orEmpty(), sport = a.text("sport") ?: return@mapNotNull null, image = web(a.text("image")),
        paragraphs = paragraphs.ifEmpty { return@mapNotNull null },
    )
}

/** newspapers.json: each day's front pages, newest day first. [catalog] (slug to country and category) corrects the feed. */
fun parsePapers(json: String, catalog: Map<String, Pair<String, String>>): Map<LocalDate, List<Paper>> {
    val root = JSONObject(json)
    return root.keys().asSequence().mapNotNull { key ->
        val day = runCatching { LocalDate.parse(key) }.getOrNull() ?: return@mapNotNull null
        day to root.optJSONArray(key).objects().mapNotNull { p ->
            val slug = p.text("slug") ?: return@mapNotNull null
            val known = catalog[slug]
            val image = web(p.text("image"))
            // Covers stored before 25 December 2026 have the site's address twice.
            val large = web(p.text("original_image")?.replace(Regex("^https?://[^/]+(?=https?://)"), ""))
            if (image == null && large == null) return@mapNotNull null
            Paper(p.text("name") ?: slug, slug, image, large, p.text("date")?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: day,
                known?.first ?: p.text("country")?.let { if (it == "GB") "UK" else it } ?: "", (known?.second ?: p.text("category")) == "desporto")
        }.distinctBy { it.country + it.slug }
    }.filter { it.second.isNotEmpty() }.sortedByDescending { it.first }.toMap(LinkedHashMap())
}

/** Every paper's most recent cover, so a paper that skipped today is still there. */
fun latestCovers(days: Map<LocalDate, List<Paper>>): List<Paper> = days.values.flatten().distinctBy { it.slug }
