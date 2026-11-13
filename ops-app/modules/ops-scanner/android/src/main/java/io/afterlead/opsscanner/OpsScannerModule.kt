package io.afterlead.opsscanner

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val DW_ACTION = "com.symbol.datawedge.api.ACTION"
private const val DW_DATA = "com.symbol.datawedge.data_string"
private const val DW_LABEL = "com.symbol.datawedge.label_type"
private const val HW_PACKAGE = "com.intermec.datacollectionservice"
private const val HW_CLAIM = "com.honeywell.aidc.action.ACTION_CLAIM_SCANNER"
private const val HW_RELEASE = "com.honeywell.aidc.action.ACTION_RELEASE_SCANNER"

/** Extras used by other rugged Android scanners (Urovo, iData, Sunmi, Newland…) in broadcast mode. */
private val GENERIC_DATA_KEYS = listOf("barcode_string", "barcodeData", "scannerdata", "value", "data", "SCAN_BARCODE1")

class OpsScannerModule : Module() {
  private var receiver: BroadcastReceiver? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context unavailable" }

  override fun definition() = ModuleDefinition {
    Name("OpsScanner")

    Events("onScan")

    Function("start") { actions: List<String> -> register(actions) }

    Function("stop") { unregister() }

    Function("deviceInfo") {
      mapOf(
        "manufacturer" to Build.MANUFACTURER,
        "model" to Build.MODEL,
        "sdkInt" to Build.VERSION.SDK_INT,
      )
    }

    /** Creates/updates a DataWedge profile bound to this app: intent output (broadcast), keystrokes off. */
    Function("configureDataWedge") { profileName: String, action: String ->
      val intentPlugin = Bundle().apply {
        putString("PLUGIN_NAME", "INTENT")
        putString("RESET_CONFIG", "true")
        putBundle("PARAM_LIST", Bundle().apply {
          putString("intent_output_enabled", "true")
          putString("intent_action", action)
          putString("intent_delivery", "2")
        })
      }
      val keystrokePlugin = Bundle().apply {
        putString("PLUGIN_NAME", "KEYSTROKE")
        putString("RESET_CONFIG", "true")
        putBundle("PARAM_LIST", Bundle().apply { putString("keystroke_output_enabled", "false") })
      }
      val profile = Bundle().apply {
        putString("PROFILE_NAME", profileName)
        putString("PROFILE_ENABLED", "true")
        putString("CONFIG_MODE", "CREATE_IF_NOT_EXIST")
        putParcelableArray("APP_LIST", arrayOf(Bundle().apply {
          putString("PACKAGE_NAME", context.packageName)
          putStringArray("ACTIVITY_LIST", arrayOf("*"))
        }))
        putParcelableArrayList("PLUGIN_CONFIG", arrayListOf(intentPlugin, keystrokePlugin))
      }
      context.sendBroadcast(Intent(DW_ACTION).putExtra("com.symbol.datawedge.api.SET_CONFIG", profile))
    }

    /** Honeywell intent API: claim the imager and route reads to our broadcast action. */
    Function("claimHoneywell") { action: String ->
      val props = Bundle().apply {
        putBoolean("DPR_DATA_INTENT", true)
        putString("DPR_DATA_INTENT_ACTION", action)
      }
      context.sendBroadcast(Intent(HW_CLAIM).apply {
        setPackage(HW_PACKAGE)
        putExtra("com.honeywell.aidc.extra.EXTRA_SCANNER", "dcs.scanner.imager")
        putExtra("com.honeywell.aidc.extra.EXTRA_PROFILE", "DEFAULT")
        putExtra("com.honeywell.aidc.extra.EXTRA_PROPERTIES", props)
      })
    }

    Function("releaseHoneywell") {
      context.sendBroadcast(Intent(HW_RELEASE).setPackage(HW_PACKAGE))
    }

    OnDestroy { unregister() }
  }

  private fun register(actions: List<String>) {
    unregister()
    if (actions.isEmpty()) return
    val filter = IntentFilter().apply {
      actions.forEach { addAction(it) }
      addCategory(Intent.CATEGORY_DEFAULT)
    }
    val r = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) {
        readScan(intent)?.let { sendEvent("onScan", it) }
      }
    }
    // Scanner services broadcast from another app: the receiver must be exported.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(r, filter, Context.RECEIVER_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      context.registerReceiver(r, filter)
    }
    receiver = r
  }

  private fun unregister() {
    val r = receiver ?: return
    receiver = null
    try {
      context.unregisterReceiver(r)
    } catch (_: IllegalArgumentException) {
    } catch (_: IllegalStateException) {
    }
  }

  private fun readScan(intent: Intent): Map<String, Any?>? {
    val extras = intent.extras ?: return null
    extras.getString(DW_DATA)?.let {
      return mapOf("data" to it, "labelType" to extras.getString(DW_LABEL), "aimId" to null, "source" to "datawedge")
    }
    if (extras.containsKey("codeId") || extras.containsKey("aimId")) {
      extras.getString("data")?.let {
        return mapOf(
          "data" to it,
          "labelType" to extras.getString("codeId"),
          "aimId" to extras.getString("aimId"),
          "source" to "honeywell",
        )
      }
    }
    for (key in GENERIC_DATA_KEYS) {
      extras.getString(key)?.let {
        return mapOf("data" to it, "labelType" to null, "aimId" to null, "source" to "intent")
      }
    }
    return null
  }
}
