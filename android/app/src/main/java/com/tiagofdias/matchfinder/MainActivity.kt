package com.tiagofdias.matchfinder

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.delay
import java.time.Instant

class MainActivity : ComponentActivity() {
    private val model: AppModel by viewModels { viewModelFactory { initializer { AppModel(application) } } }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        val clear = android.graphics.Color.TRANSPARENT
        enableEdgeToEdge(SystemBarStyle.light(clear, clear), SystemBarStyle.light(clear, clear))
        if (savedInstanceState == null) openGame(intent)
        setContent { App(model) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openGame(intent)
    }

    /** Shows the game of a tapped reminder, but not again when the app is reopened from the recent apps. */
    private fun openGame(intent: Intent) {
        if (intent.hasExtra(GAME) && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) model.tapped = intent.getIntExtra(GAME, 0)
    }

    companion object { const val GAME = "game" }
}

enum class Tab(val icon: Int, val pt: String, val en: String) {
    Games(R.drawable.ic_tv, "Jogos", "Games"),
    Favourites(R.drawable.ic_star, "Favoritos", "Favourites"),
    News(R.drawable.ic_news, "Notícias", "News"),
    Papers(R.drawable.ic_paper, "Jornais", "Papers");

    companion object {
        /** Papers stays hidden until giornalone.it allows its covers here. */
        val shown = entries - Papers
    }
}

@Composable
fun App(model: AppModel) {
    LifecycleResumeEffect(Unit) { model.resume(); onPauseOrDispose {} }
    LaunchedEffect(Unit) { while (true) { delay(60_000); model.now = Instant.now() } } // Keeps "On now" and "starts in" right.
    MatchFinderTheme(model.words, model.choices.textScale) {
        val words = LocalWords.current
        var tab by rememberSaveable { mutableStateOf(Tab.Games) }
        var article by remember { mutableStateOf<Article?>(null) }
        var paper by remember { mutableStateOf<Paper?>(null) }
        var match by remember { mutableStateOf<Match?>(null) }
        var settings by rememberSaveable { mutableStateOf(false) }
        val kept = rememberSaveableStateHolder()
        val ask = rememberAsk()
        val toggle = { team: String ->
            val adding = !model.choices.follows(team)
            model.toggle(team)
            if (adding && model.choices.reminders) ask()
        }
        LaunchedEffect(model.tapped, model.guide) {
            val game = model.guide?.matches?.find { it.id == model.tapped } ?: return@LaunchedEffect
            settings = false
            match = game
            model.tapped = null
        }

        BackHandler(tab != Tab.Games) { tab = Tab.Games }
        Box(Modifier.fillMaxSize().background(Color.White)) {
            Scaffold(
                containerColor = Color.White,
                bottomBar = { TabBar(tab, model.followed.size) { tab = it } },
            ) { inner ->
                Column(Modifier.padding(bottom = inner.calculateBottomPadding()).statusBarsPadding()) {
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Match Finder", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                        IconAction(R.drawable.ic_settings, words.say("Definições", "Settings"), { settings = true })
                    }
                    model.update?.let { UpdateNotice(it, model) }
                    if (model.offline && model.guide != null) Notice(words.say("Sem internet. Está a ver a última lista guardada.", "You are offline. This is the last saved list."))
                    kept.SaveableStateProvider(tab.name) {
                        when (tab) {
                            Tab.Games -> GamesScreen(model) { match = it }
                            Tab.Favourites -> FavouritesScreen(model, toggle, { match = it }, { article = it })
                            Tab.News -> NewsScreen(model) { article = it }
                            Tab.Papers -> PapersScreen(model) { paper = it }
                        }
                    }
                }
            }
            Page(article, { article = null }) { ArticlePage(it, model.now, model.zone) { article = null } }
            Page(paper, { paper = null }) { PaperPage(it) { paper = null } }
        }
        match?.let { m -> MatchSheet(m, model, toggle, { model.toggleAlert(m); if (model.choices.reminds(m)) ask() }) { match = null } }
        if (settings) SettingsSheet(model) { settings = false }
    }
}

/** Asks to allow notifications, when Android needs that and it was not allowed yet. */
@Composable
private fun rememberAsk(): () -> Unit {
    val context = LocalContext.current
    if (Build.VERSION.SDK_INT < 33 || LocalInspectionMode.current) return {}
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    return {
        if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED)
            ask.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}

/** A full page over the tabs. It slides in, and Back closes it. */
@Composable
private fun <T : Any> Page(value: T?, onClose: () -> Unit, content: @Composable (T) -> Unit) {
    BackHandler(value != null, onClose)
    AnimatedContent(
        value, label = "page",
        transitionSpec = { (slideInHorizontally { it / 4 } + fadeIn()) togetherWith (slideOutHorizontally { it / 4 } + fadeOut()) },
    ) { shown -> if (shown != null) Box(Modifier.fillMaxSize().background(Color.White)) { content(shown) } }
}

@Composable
private fun TabBar(tab: Tab, followed: Int, onTab: (Tab) -> Unit) {
    val words = LocalWords.current
    Column {
        HorizontalDivider(color = Ink.line)
        NavigationBar(containerColor = Color.White, tonalElevation = 0.dp) {
            Tab.shown.forEach { t ->
                NavigationBarItem(
                    selected = t == tab, onClick = { onTab(t) },
                    icon = {
                        BadgedBox({ if (t == Tab.Favourites && followed > 0) Badge(Modifier.offset(x = 6.dp), containerColor = Ink.text, contentColor = Color.White) { Text("$followed") } }) { Glyph(t.icon, 24) }
                    },
                    label = { Text(words.say(t.pt, t.en), style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = Ink.text, selectedTextColor = Ink.text, indicatorColor = Ink.sky, unselectedIconColor = Ink.quiet, unselectedTextColor = Ink.quiet,
                    ),
                )
            }
        }
    }
}

@Composable
private fun Notice(text: String) = Text(
    text, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(16.dp)).background(Ink.surface).padding(14.dp),
    style = MaterialTheme.typography.bodySmall,
)

@Composable
private fun UpdateNotice(update: Update, model: AppModel) {
    val words = LocalWords.current
    val context = LocalContext.current
    val step = Updates.step
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).clip(RoundedCornerShape(20.dp)).background(Ink.surface).padding(start = 14.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            when (step) {
                is Updates.Step.Downloading -> words.say("A descarregar a nova versão: ${step.percent}%", "Downloading the new version: ${step.percent}%")
                Updates.Step.Failed -> words.say("Não foi possível atualizar aqui. Tente pelo browser.", "Could not update here. Try in the browser.")
                Updates.Step.Ready -> words.say("Há uma nova versão da app.", "A new version of the app is available.")
            },
            Modifier.weight(1f).padding(vertical = 10.dp), style = MaterialTheme.typography.bodySmall,
        )
        when (step) {
            is Updates.Step.Downloading -> return@Row
            Updates.Step.Failed -> Action(words.say("Abrir", "Open"), { Links.open(context, update.url, words) }, strong = true)
            Updates.Step.Ready -> Action(words.say("Atualizar", "Update"), model::installUpdate, strong = true)
        }
        IconAction(R.drawable.ic_close, words.say("Mais tarde", "Later"), { Updates.step = Updates.Step.Ready; model.skipUpdate() })
    }
}
