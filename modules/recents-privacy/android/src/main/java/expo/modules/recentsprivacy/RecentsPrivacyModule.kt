package expo.modules.recentsprivacy

import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Nasconde l'anteprima di PitStop nell'elenco delle app recenti (SPEC.md §10, P29).
 *
 * - Da Android 13 si usa setRecentsScreenshotEnabled(false): sparisce solo l'anteprima,
 *   gli screenshot continuano a funzionare.
 * - Prima di Android 13 l'unico modo è FLAG_SECURE, che blocca anche gli screenshot.
 *
 * La scelta si riapplica quando l'app torna in primo piano, nel caso Android abbia ricreato
 * l'Activity.
 */
class RecentsPrivacyModule : Module() {
  @Volatile private var hidden = false

  override fun definition() = ModuleDefinition {
    Name("RecentsPrivacy")

    Function("setHidden") { value: Boolean ->
      hidden = value
      apply()
    }

    OnActivityEntersForeground { apply() }
  }

  private fun apply() {
    val activity = appContext.currentActivity ?: return
    val hide = hidden
    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        activity.setRecentsScreenshotEnabled(!hide)
      } else if (hide) {
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }
  }
}
