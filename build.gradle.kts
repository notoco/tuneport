plugins { id("com.android.application") version "8.5.2" }

android {
    namespace = "pl.domowe.tuneport"
    compileSdk = 35
    defaultConfig {
        applicationId = "pl.domowe.tuneport"
        minSdk = 29
        targetSdk = 35
        versionCode = 36
        versionName = "2.19.1"
        manifestPlaceholders["label"] = "Tuneport"
    }
    sourceSets["main"].apply {
        manifest.srcFile("AndroidManifest.xml")
        java.setSrcDirs(listOf("src"))
        res.setSrcDirs(listOf("res"))
        assets.setSrcDirs(listOf("assets"))
    }
    signingConfigs {
        create("own") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "tuneport"
            keyPassword = "android"
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs["own"]
        }
        // A separate app, which can be driven from a computer and leaves the real favorites alone.
        debug {
            applicationIdSuffix = ".test"
            manifestPlaceholders["label"] = "Tuneport test"
            isMinifyEnabled = true // the same code as in the real one
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs["own"]
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint { checkReleaseBuilds = false; checkOnly += "NewApi" } // ./gradlew lintDebug finds what older Android does not have
}

dependencies {
    val media3 = "1.8.0"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-session:$media3")
}

// The app stays light: no release bigger than pi megabytes.
tasks.matching { it.name == "assembleRelease" }.configureEach {
    val apk = layout.buildDirectory.file("outputs/apk/release/tuneport-release.apk")
    doLast {
        val size = apk.get().asFile.length()
        check(size <= 3_141_592) { "The APK has $size bytes, more than pi megabytes" }
    }
}
