plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// The Android that the tests run on. Gradle downloads it, because it retries and keeps a copy; Robolectric does neither.
// Both versions are tied to the Robolectric version; a test that asks for another one says which file is missing.
val androidForTests = listOf("14-robolectric-10818077-i7", "15-robolectric-12650502-i7").map {
    configurations.detachedConfiguration(dependencies.create("org.robolectric:android-all-instrumented:$it")).apply { isTransitive = false }
}
val testAndroid = tasks.register<Sync>("testAndroid") {
    from(androidForTests)
    into(layout.buildDirectory.dir("test-android"))
}

android {
    namespace = "com.tiagofdias.matchfinder"
    compileSdk = 35
    defaultConfig {
        // Not the old app's id: Android refuses to install over what an app signed with another key left behind.
        applicationId = "com.tiagofdias.matchfinder.app"
        minSdk = 26
        targetSdk = 35
        // Raise both for every published APK, and versionCode in frontend/public/app-version.json too.
        versionCode = 13
        versionName = "2.9"
        // -PtestSource builds an old version that looks for updates at another address, for android/update-check.py.
        val testSource = project.findProperty("testSource") as String?
        if (testSource != null) versionCode = 1
        buildConfigField("String", "SOURCE", "\"${testSource ?: "https://tiagofdias.github.io/MATCH-FINDER/"}\"")
        manifestPlaceholders["cleartext"] = testSource != null
    }
    // The signing key comes from environment variables and is never stored in the repository.
    val keystore = System.getenv("ANDROID_KEYSTORE_PATH")
    signingConfigs {
        if (keystore != null) create("release") {
            storeFile = file(keystore)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // -PtestSigning builds the same APK with a throwaway key, for android/phone-check.py.
            signingConfig = signingConfigs.findByName("release") ?: if (project.hasProperty("testSigning")) signingConfigs.getByName("debug") else null
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    // Country names and competition words are shared with the website.
    sourceSets["main"].assets.srcDir("../../frontend/src/data")
    testOptions.unitTests {
        isIncludeAndroidResources = true
        all {
            it.setForkEvery(1)
            it.maxParallelForks = 3
            it.maxHeapSize = "2g"
            it.systemProperty("robolectric.graphicsMode", "NATIVE")
            it.dependsOn(testAndroid)
            it.systemProperty("robolectric.offline", "true")
            it.systemProperty("robolectric.dependency.dir", testAndroid.get().destinationDir.path)
            it.systemProperty("shots", System.getenv("SHOTS") ?: "")
            it.systemProperty("site", System.getenv("SITE_DATA") ?: "")
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.14.1")
    testImplementation("androidx.test.ext:junit:1.2.1")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("androidx.work:work-testing:2.10.0")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
