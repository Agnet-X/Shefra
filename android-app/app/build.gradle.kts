plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appBuildProp = (project.findProperty("appBuild") as String?)?.toIntOrNull() ?: 0
val appVersionProp = (project.findProperty("appVersion") as String?)?.takeIf { it.isNotBlank() } ?: "1.0.0"

android {
    namespace = "com.shefra.game"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.shefra.game"
        minSdk = 24
        targetSdk = 35
        versionCode = maxOf(1, appBuildProp)
        versionName = appVersionProp
        buildConfigField("int", "APP_BUILD", appBuildProp.toString())
        buildConfigField("String", "APP_VERSION", "\"$appVersionProp\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("org.jetbrains.kotlin:kotlin-stdlib:2.0.21")
}
