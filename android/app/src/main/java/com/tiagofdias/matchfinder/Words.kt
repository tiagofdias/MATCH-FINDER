package com.tiagofdias.matchfinder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

private val MARKS = Regex("\\p{Mn}+")
private fun plain(text: String) = Normalizer.normalize(text, Normalizer.Form.NFD).replace(MARKS, "").lowercase(Locale.ROOT)

/** "Vitória SC" and "vitoria-sc " get the same key: no accents, capitals or signs. */
fun fold(text: String) = plain(text).replace(Regex("[^a-z0-9]+"), " ").trim()

fun clubKey(name: String) = plain(name).replace(Regex("[.\\-]"), " ")
    .replace(Regex("\\b(fc|sc|sl|cr|cf|cd|gd|ud|ad|rc|ac|slb|fcp|scp|cp|est|scu|de|do|da|dos|das|e)\\b"), "").replace(Regex("\\s+"), " ").trim()

/** Everything the app says, in the chosen language. Names of teams and competitions come from the website's own lists. */
class Words(val pt: Boolean, private val data: WordData, private val competitionNames: Map<String, String> = emptyMap()) {
    val locale: Locale = if (pt) Locale("pt", "PT") else Locale.UK
    fun say(pt: String, en: String) = if (this.pt) pt else en
    fun count(n: Int, pt: String, pts: String, en: String, ens: String) = "$n " + if (n == 1) say(pt, en) else say(pts, ens)
    fun games(n: Int) = count(n, "jogo", "jogos", "game", "games")

    fun team(name: String): String {
        val key = plain(name).trim()
        if (key in PLACEHOLDERS) return say("A definir", "TBD")
        return if (pt) name else data.countries[key] ?: name
    }

    fun sport(name: String) = if (pt) name else SPORTS[name] ?: name

    fun competition(name: String?): String {
        if (name == null) return say("Jogo particular", "Friendly")
        return (if (pt) name else english(name)).replace(SPORT_PREFIX, "")
    }

    private fun english(name: String): String {
        competitionNames[name]?.let { return it }
        var out = Normalizer.normalize(name, Normalizer.Form.NFD).replace(Regex("(?i)\\bsub\\s*-?\\s*(\\d{1,2})\\b"), "U-$1")
        for ((find, english) in data.competitions) out = find.replace(out) { it.groupValues[1] + english }
        val women = Regex("(?i)women's")
        val men = Regex("(?i)\\bmen's\\b")
        if (women.containsMatchIn(out)) out = "Women's " + out.replace(women, "") else if (men.containsMatchIn(out)) out = "Men's " + out.replace(men, "")
        return Normalizer.normalize(out, Normalizer.Form.NFC).replace(Regex("\\s{2,}"), " ").trim()
    }

    /** "Futebol, masculinas, seniores", or "Todas as equipas" when nothing was narrowed. */
    fun scope(s: Scope): String = (s.sports.map(::sport) + listOfNotNull(
        s.women?.let { if (it) say("Femininas", "Women's") else say("Masculinas", "Men's") },
        s.youth?.let { if (it) say("Formação", "Youth") else say("Seniores", "Senior") },
    )).joinToString(", ").lowercase(locale).cap().ifEmpty { say("Todas as equipas", "All teams") }

    fun squad(name: String) = if (pt) name else name.replace("Sub-", "U")

    // Dates and times
    fun time(at: Instant, zone: ZoneId): String = DateTimeFormatter.ofPattern("HH:mm", Locale.UK).withZone(zone).format(at)
    fun weekday(day: LocalDate, today: LocalDate, short: Boolean = false): String = when {
        day == today -> say("Hoje", "Today")
        day == today.plusDays(1) && !short -> say("Amanhã", "Tomorrow")
        day == today.minusDays(1) && !short -> say("Ontem", "Yesterday")
        else -> day.dayOfWeek.getDisplayName(TextStyle.FULL_STANDALONE, locale).substringBefore("-").let { if (short) it.take(3) else it }.cap()
    }
    fun date(day: LocalDate): String = DateTimeFormatter.ofPattern(say("d 'de' MMMM", "d MMMM"), locale).format(day)
    fun dateTime(at: Instant, zone: ZoneId): String = date(at.atZone(zone).toLocalDate()) + ", " + time(at, zone)

    fun ago(at: Instant, now: Instant): String {
        val minutes = Duration.between(at, now).toMinutes().coerceAtLeast(0)
        val hours = Math.round(minutes / 60.0).toInt()
        val days = Math.round(hours / 24.0).toInt()
        return when {
            minutes < 60 -> say("há ${maxOf(1, minutes)} min", "${maxOf(1, minutes)} min ago")
            hours < 24 -> say("há $hours h", "$hours h ago")
            else -> if (pt) "há " + count(days, "dia", "dias", "", "") else count(days, "", "", "day", "days") + " ago"
        }
    }

    fun startsIn(at: Instant, now: Instant): String {
        val minutes = Duration.between(now, at).toMinutes()
        val hours = Math.round(minutes / 60.0).toInt()
        val days = Math.round(hours / 24.0).toInt()
        return when {
            minutes <= 0 -> say("A começar", "Starting")
            minutes < 60 -> say("Começa daqui a $minutes min", "Starts in $minutes min")
            hours < 24 -> say("Começa daqui a $hours h", "Starts in $hours h")
            else -> say("Daqui a ", "In ") + count(days, "dia", "dias", "day", "days")
        }
    }

    fun country(code: String) = data.papers[code]?.let { if (pt) it.first else it.second } ?: Locale("", if (code == "UK") "GB" else code).getDisplayCountry(locale)

    companion object {
        private val PLACEHOLDERS = setOf("a definir", "tbd", "confirmar", "a confirmar", "por definir", "a decidir")
        private val SPORT_PREFIX = Regex("(?i)^(Futebol( Americano| de Praia)?|Futsal|Basquetebol|Andebol|Voleibol|Hóquei|Rugby|Football|American Football|Beach Soccer|Basketball|Handball|Volleyball|Hockey)\\s+-\\s+")
        private val SPORTS = mapOf(
            "Futebol" to "Football", "Futebol de Praia" to "Beach soccer", "Basquetebol" to "Basketball", "Andebol" to "Handball", "Voleibol" to "Volleyball",
            "Hóquei" to "Hockey", "Hóquei em Patins" to "Roller hockey", "Hóquei no Gelo" to "Ice hockey", "Futebol Americano" to "American football", "Râguebi" to "Rugby",
            "E-Sports" to "Esports", "Ténis" to "Tennis", "Ciclismo" to "Cycling", "Atletismo" to "Athletics", "Motores" to "Motorsport", "Outras modalidades" to "Other sports",
        )
    }
}

fun String.cap() = replaceFirstChar { it.uppercase() }

/** Lists shared with the website: country names, competition words, newspapers. Read once. */
class WordData(context: Context) {
    val countries: Map<String, String>
    val competitions: List<Pair<Regex, String>>
    /** Country code to its Portuguese and English names. */
    val papers: Map<String, Pair<String, String>>
    /** Newspaper to its country and category. */
    val catalog: Map<String, Pair<String, String>>

    init {
        fun read(name: String) = context.assets.open(name).bufferedReader().use { it.readText() }
        val words = JSONObject(read("translations.json"))
        countries = words.getJSONObject("countries").let { o -> o.keys().asSequence().associateWith { o.getString(it) } }
        competitions = words.getJSONArray("competitions").let { a -> (0 until a.length()).map { a.getJSONArray(it) } }.map { rule ->
            // Letters may carry an accent; the phrase must stand on its own.
            val phrase = rule.getString(0).map { c -> if (c == ' ') "\\s+" else if (c in 'a'..'z') "$c\\p{Mn}*" else Regex.escape(c.toString()) }.joinToString("")
            Regex("(?i)(^|[^\\p{L}])(?:$phrase)(?=[^\\p{L}]|$)") to rule.getString(1)
        }
        papers = JSONObject(read("country_meta.json")).let { o -> o.keys().asSequence().associateWith { k -> o.getJSONObject(k).let { it.getString("namePt") to it.getString("nameEn") } } }
        catalog = JSONArray(read("newspaper_catalog.json")).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
            .associate { it.getString("slug") to (it.getString("country") to it.getString("category")) }
    }
}

/** National teams, by the Portuguese names the guide uses. */
object Nations {
    private const val CODES = "AD AE AF AL AM AO AR AT AU AZ BA BE BF BG BH BI BJ BO BR BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DK DO DZ EC EE EG ER ES ET FI FJ FO FR GA GB GE GH GI GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KM KR KW KZ LA LB LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PR PS PT PY QA RO RS RU RW SA SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TM TN TR TT TW TZ UA UG US UY UZ VE VN YE ZA ZM ZW"
    val names: List<String> by lazy {
        val locale = Locale("pt", "PT")
        (CODES.split(" ").map { Locale("", it).getDisplayCountry(locale) } +
            listOf("Inglaterra", "Escócia", "País de Gales", "Irlanda do Norte", "Kosovo", "Coreia do Sul", "Estados Unidos", "EUA", "Rep. Checa", "Chéquia", "República da Irlanda", "Costa do Marfim", "Cabo Verde"))
            .distinct().sortedBy { fold(it) }
    }
    private val keys by lazy { names.map(::fold).toSet() }

    /** "Portugal" and "Portugal Sub-19" are national teams; "Sporting" is not. */
    fun has(name: String) = fold(name).replace(Regex("\\b(sub|u)\\s?\\d{2}\\b"), "").replace(Regex("\\b(b|feminino|feminina|masculino)\\b"), "").trim() in keys
}

object Channels {
    fun name(channel: String) = channel.trim().replace(Regex("(?i)^SPORT TV"), "Sport TV")

    /** The subscriptions someone can have at home. Each brings all of its channels. */
    val PAY = listOf("Sport TV", "DAZN", "Benfica TV")

    /** The subscription a channel needs, or null when it is free. */
    private fun pay(channel: String): String? {
        val c = channel.uppercase(Locale.ROOT).trim()
        return when {
            c == "SPORT TV+" -> null
            c.startsWith("SPORT TV") -> "Sport TV"
            c.contains("DAZN") -> "DAZN"
            c.contains("BENFICA TV") || c.contains("BTV") -> "Benfica TV"
            else -> null
        }
    }

    fun isFree(channel: String) = pay(channel) == null

    /** Free on every game, or an offer for this one. */
    fun isFree(channel: String, match: Match) = channel in match.freeChannels || isFree(channel)

    /** Free, or part of one of the subscriptions in [mine]. */
    fun canWatch(channel: String, match: Match, mine: Set<String>) = isFree(channel, match) || pay(channel) in mine

    private fun page(channel: String): String? {
        val c = channel.uppercase(Locale.ROOT).replace(Regex("\\s+"), "")
        return when {
            c in setOf("RTP1", "RTP2", "RTP3") -> "https://www.rtp.pt/play/direto/${c.lowercase(Locale.ROOT)}"
            Regex("^RTP(PLAY)?DESPORTO").containsMatchIn(c) -> "https://www.youtube.com/@RTPDesporto/streams"
            c == "SIC" -> "https://sic.pt/direto"
            c == "TVI" -> "https://tviplayer.iol.pt/direto"
            c == "LIVEMODETV" -> "https://livemodetv.pt/"
            else -> null
        }
    }

    /** Where this channel shows this game, or null for channels only a TV box has. */
    fun url(channel: String, match: Match): String? {
        val c = channel.uppercase(Locale.ROOT).trim()
        if (channel in match.freeChannels) return match.channelUrls[channel]
        if (c.startsWith("DAZN") && c != "DAZN ONLINE") return null
        match.channelUrls[channel]?.let { return it }
        val s = match.streamUrl.orEmpty().lowercase(Locale.ROOT)
        val fits = (c.contains("LIVEMODE") && (s.contains("youtu") || s.contains("livemode"))) ||
            (Regex("^RTP (DESPORTO|ARENA)").containsMatchIn(c) && (s.contains("rtp.pt") || s.contains("youtube.com") || s.contains("twitch.tv"))) ||
            (c == "DAZN ONLINE" && s.contains("dazn"))
        return if (fits) match.streamUrl else page(channel)
    }
}

/** True when a story names one of the teams. "Sporting" alone is the Lisbon club, not Braga or Gijón. */
fun Article.isAbout(teams: Collection<String>): Boolean {
    val text = " ${fold("$title $snippet")} "
    return teams.any { team ->
        val key = fold(team)
        when (key) {
            "sporting" -> Regex("\\bsporting\\b(?!\\s+(?:(?:de|da|do)\\s+)?(?:braga|gijon|charleroi|kansas|covilha|espinho|tomar|horta|farense|ideal|guadalupe|viana))").containsMatchIn(text)
            else -> (listOf(key) + ALIASES[key].orEmpty()).any { text.contains(" $it ") }
        }
    }
}
private val ALIASES = mapOf("benfica" to listOf("slb"), "fc porto" to listOf("futebol clube do porto"), "portugal" to listOf("selecao nacional", "selecao portuguesa"))

private val WOMEN = Regex("\\bfeminin[oa]s?\\b")
private val YOUTH = Regex("\\b(?:sub|u) ?(?:1\\d|2[0-3])\\b|\\b(?:juniores|juvenis|iniciados|liga revelacao|youth league)\\b")

/** The story is within the chosen sports. Men or women and age count by the words of the story. */
fun Article.fits(scope: Scope): Boolean {
    val text = fold("$title $snippet")
    return scope.hasSport(sport) && (scope.women == null || scope.women == WOMEN.containsMatchIn(text)) && (scope.youth == null || scope.youth == YOUTH.containsMatchIn(text))
}
