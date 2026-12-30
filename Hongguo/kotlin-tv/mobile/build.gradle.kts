// SPDX-License-Identifier: GPL-3.0-only
plugins { id("com.android.application"); kotlin("android") }

android {
    namespace = "com.hongguotv.senior"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.hongguotv.senior"
        minSdk = 21
        targetSdk = 36
        versionCode = 2
        versionName = "1.0.0-beta2"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }
    kotlinOptions { jvmTarget = "17" }
    packaging.resources.excludes += setOf("META-INF/versions/**", "META-INF/*.kotlin_module",
        "org/bouncycastle/pqc/**", "org/bouncycastle/x509/**")
}
dependencies {
    implementation(project(":core")) { exclude(group = "org.json") }
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.core:core:1.13.1")
    implementation("androidx.media3:media3-exoplayer:1.8.0")
    implementation("androidx.media3:media3-ui:1.8.0")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs_nio:2.1.5")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
}

// Reuse the original bounded artwork cache without linking TV activities or services.
val sharedArtwork by tasks.registering(Sync::class) {
    from("../app/src/main/kotlin/com/hongguotv/nativeapp") {
        include("ArtworkLoader.kt", "ArtworkCache.kt")
    }
    into(layout.buildDirectory.dir("generated/artwork"))
}
android.sourceSets["main"].java.srcDir(layout.buildDirectory.dir("generated/artwork"))
tasks.named("preBuild").configure { dependsOn(sharedArtwork) }
