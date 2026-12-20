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

    val keystoreFile = System.getenv("SHEFRA_KEYSTORE_FILE")?.takeIf { it.isNotBlank() }?.let { file(it) }
    val keystorePassword = System.getenv("SHEFRA_KEYSTORE_PASSWORD")?.takeIf { it.isNotBlank() }
    val keyAliasName = System.getenv("SHEFRA_KEY_ALIAS")?.takeIf { it.isNotBlank() }
    val keyPasswordValue = System.getenv("SHEFRA_KEY_PASSWORD")?.takeIf { it.isNotBlank() }
    val hasReleaseSigning = keystoreFile != null && keystoreFile.exists() &&
        keystorePassword != null && keyAliasName != null && keyPasswordValue != null

    if (hasReleaseSigning) {
        signingConfigs {
            create("release") {
                storeFile = keystoreFile
                storePassword = keystorePassword
                keyAlias = keyAliasName
                keyPassword = keyPasswordValue
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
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
