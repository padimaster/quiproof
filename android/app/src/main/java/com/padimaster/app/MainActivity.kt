package com.padimaster.app

import android.app.PendingIntent
import android.content.Intent
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.os.Build
import android.os.Bundle
import android.util.Log
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint
import com.facebook.react.defaults.DefaultReactActivityDelegate
import expo.modules.ReactActivityDelegateWrapper
import expo.modules.splashscreen.SplashScreenManager
import com.padimaster.app.PassportReaderPackage
import com.padimaster.app.PassportReaderModuleRefactored

class MainActivity : ReactActivity() {
  private var nfcAdapter: NfcAdapter? = null
  private var pendingNfcTag: Tag? = null
  private val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
  private val maxRetries = 10
  private var retryCount = 0
  private var lastProcessedTagId: String? = null
  private var isProcessingTag = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // Set the theme to AppTheme BEFORE onCreate to support
    // coloring the background, status bar, and navigation bar.
    // This is required for expo-splash-screen.
    // setTheme(R.style.AppTheme);
    // @generated begin expo-splashscreen - expo prebuild (DO NOT MODIFY) sync-f3ff59a738c56c9a6119210cb55f0b613eb8b6af
    SplashScreenManager.registerOnActivity(this)
    // @generated end expo-splashscreen
    super.onCreate(null)
    nfcAdapter = NfcAdapter.getDefaultAdapter(this)
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "main"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          DefaultNewArchitectureEntryPoint.fabricEnabled,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              DefaultNewArchitectureEntryPoint.fabricEnabled
          ){})
  }

  override fun onResume() {
    super.onResume()
    Log.d("MainActivity", "onResume called")
    nfcAdapter?.let { adapter ->
      if (!adapter.isEnabled) {
        Log.w("MainActivity", "NFC adapter is not enabled")
        return@let
      }
      val intent = Intent(this, javaClass).apply {
        addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
      }
      val flags =
          (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0) or
              PendingIntent.FLAG_UPDATE_CURRENT
      val pendingIntent = PendingIntent.getActivity(this, 0, intent, flags)
      adapter.enableForegroundDispatch(this, pendingIntent, null, null)
      Log.d("MainActivity", "✓ NFC foreground dispatch enabled")
    } ?: Log.w("MainActivity", "NFC adapter is null")
    
    // Process any pending NFC intent
    val currentIntent = intent
    if (currentIntent != null) {
      Log.d("MainActivity", "Processing intent in onResume: ${currentIntent.action}")
      handleNFCIntent(currentIntent)
    }
  }

  override fun onPause() {
    super.onPause()
    nfcAdapter?.disableForegroundDispatch(this)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    Log.d("MainActivity", "onNewIntent called with action: ${intent.action}")
    handleNFCIntent(intent)
  }
  
  private fun handleNFCIntent(intent: Intent) {
    val action = intent.action
    Log.d("MainActivity", "========================================")
    Log.d("MainActivity", "handleNFCIntent CALLED")
    Log.d("MainActivity", "Action: $action")
    Log.d("MainActivity", "========================================")
    
    if (action == NfcAdapter.ACTION_TAG_DISCOVERED ||
        action == NfcAdapter.ACTION_TECH_DISCOVERED ||
        action == NfcAdapter.ACTION_NDEF_DISCOVERED) {
      
      Log.d("MainActivity", "✓ Valid NFC action detected")
      
      val tag: Tag? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(NfcAdapter.EXTRA_TAG, Tag::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra(NfcAdapter.EXTRA_TAG)
      }
      
      if (tag == null) {
        Log.e("MainActivity", "❌ NFC tag is null!")
        return
      }
      
      val tagId = tag.id.joinToString { "%02X".format(it) }
      Log.d("MainActivity", "✓ NFC tag extracted from intent")
      Log.d("MainActivity", "Tag ID: $tagId")
      Log.d("MainActivity", "Tag technologies: ${tag.techList.joinToString()}")
      
      // Prevent duplicate processing of the same tag
      if (isProcessingTag && lastProcessedTagId == tagId) {
        Log.d("MainActivity", "⚠️ Tag $tagId is already being processed, ignoring duplicate")
        return
      }
      
      // Check if this is the same tag we just processed
      if (lastProcessedTagId == tagId) {
        Log.d("MainActivity", "⚠️ Tag $tagId was already processed, ignoring duplicate detection")
        return
      }
      
      try {
        isProcessingTag = true
        lastProcessedTagId = tagId
        
        // Get module instance directly instead of through React context
        val module = PassportReaderModuleRefactored.getInstance()
        
        if (module == null) {
          Log.w("MainActivity", "⚠️ PassportReaderModuleRefactored not initialized yet, caching tag and will retry...")
          pendingNfcTag = tag
          retryCount = 0
          retryHandleNfcTag()
          return
        }
        
        Log.d("MainActivity", "✓ PassportReaderModuleRefactored instance available")
        Log.d("MainActivity", "Calling handleNFCTag directly on module instance")
        module.handleNFCTag(tag)
        
        // Reset processing flag after a delay to allow re-scanning
        // The flag will be reset when a new tag is detected or after timeout
        mainHandler.postDelayed({
          if (lastProcessedTagId == tagId) {
            isProcessingTag = false
            Log.d("MainActivity", "Reset processing flag for tag $tagId")
          }
        }, 5000) // Reset after 5 seconds
      } catch (e: Exception) {
        Log.e("MainActivity", "❌ Error handling NFC tag", e)
        Log.e("MainActivity", "Exception type: ${e.javaClass.simpleName}")
        Log.e("MainActivity", "Exception message: ${e.message}")
        e.printStackTrace()
        isProcessingTag = false
      }
    } else {
      Log.d("MainActivity", "Not an NFC action, ignoring")
    }
  }
  
  private fun retryHandleNfcTag() {
    retryCount++
    Log.d("MainActivity", "Retry attempt $retryCount of $maxRetries")
    
    if (retryCount > maxRetries) {
      Log.e("MainActivity", "❌ Max retries reached, PassportReaderModule never initialized")
      pendingNfcTag = null
      retryCount = 0
      return
    }
    
    mainHandler.postDelayed({
      val tag = pendingNfcTag
      if (tag == null) {
        Log.d("MainActivity", "No pending NFC tag to process")
        return@postDelayed
      }
      
      try {
        val module = PassportReaderModuleRefactored.getInstance()
        
        if (module == null) {
          Log.w("MainActivity", "⚠️ PassportReaderModuleRefactored still not initialized, retrying in 500ms...")
          retryHandleNfcTag()
          return@postDelayed
        }
        
        Log.d("MainActivity", "✓ PassportReaderModuleRefactored is now available on retry $retryCount!")
        Log.d("MainActivity", "Calling handleNFCTag on module instance")
        module.handleNFCTag(tag)
        pendingNfcTag = null
        retryCount = 0
      } catch (e: Exception) {
        Log.e("MainActivity", "❌ Error in retry handler", e)
        e.printStackTrace()
        retryHandleNfcTag()
      }
    }, 500) // Wait 500ms before retrying
  }

  /**
    * Align the back button behavior with Android S
    * where moving root activities to background instead of finishing activities.
    * @see <a href="https://developer.android.com/reference/android/app/Activity#onBackPressed()">onBackPressed</a>
    */
  override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
          if (!moveTaskToBack(false)) {
              // For non-root activities, use the default implementation to finish them.
              super.invokeDefaultOnBackPressed()
          }
          return
      }

      // Use the default back button implementation on Android S
      // because it's doing more than [Activity.moveTaskToBack] in fact.
      super.invokeDefaultOnBackPressed()
  }
}
