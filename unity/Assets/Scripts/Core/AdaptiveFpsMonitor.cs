using UnityEngine;

namespace EarthHorizon.Core
{
    /// <summary>
    /// Dynamically adjusts URP renderScale inside the active preset's safe window
    /// to maintain stable 30 or 60 FPS frame pacing on thermally constrained Android GPUs.
    /// </summary>
    public sealed class AdaptiveFpsMonitor : MonoBehaviour
    {
        [SerializeField] private QualityPresetManager presetManager;
        [SerializeField] private bool enableDynamicScale = true;
        [SerializeField] private float sampleWindowSeconds = 1.5f;
        [SerializeField] private float scaleStepDown = 0.05f;
        [SerializeField] private float scaleStepUp = 0.025f;

        public float SmoothedFps { get; private set; } = 60f;
        public float CurrentRenderScale { get; private set; } = 1.0f;

        private float _accumTime;
        private int _accumFrames;
        private float _cooldown;

        private void OnEnable()
        {
            if (presetManager != null)
            {
                presetManager.OnPresetChanged += HandlePresetChanged;
                CurrentRenderScale = presetManager.ActiveProfile.renderScale;
            }
        }

        private void OnDisable()
        {
            if (presetManager != null)
            {
                presetManager.OnPresetChanged -= HandlePresetChanged;
            }
        }

        private void HandlePresetChanged(GraphicsPresetProfile profile, FrameRateTarget targetFps)
        {
            CurrentRenderScale = profile.renderScale;
            _accumTime = 0f;
            _accumFrames = 0;
            _cooldown = 1.5f;
        }

        private void Update()
        {
            if (presetManager == null) return;

            _accumTime += Time.unscaledDeltaTime;
            _accumFrames++;

            if (_cooldown > 0f)
            {
                _cooldown -= Time.unscaledDeltaTime;
                return;
            }

            if (_accumTime < sampleWindowSeconds) return;

            SmoothedFps = _accumFrames / Mathf.Max(0.001f, _accumTime);
            _accumTime = 0f;
            _accumFrames = 0;

            if (!enableDynamicScale) return;

            GraphicsPresetProfile profile = presetManager.ActiveProfile;
            float target = (float)presetManager.CurrentTargetFps;
            float lowThreshold = target * 0.88f;
            float highThreshold = target * 0.985f;

            if (SmoothedFps < lowThreshold && CurrentRenderScale > profile.minDynamicRenderScale)
            {
                CurrentRenderScale = Mathf.Max(profile.minDynamicRenderScale, CurrentRenderScale - scaleStepDown);
                presetManager.ApplyDynamicRenderScale(CurrentRenderScale);
                _cooldown = 1.0f;
            }
            else if (SmoothedFps >= highThreshold && CurrentRenderScale < profile.renderScale)
            {
                CurrentRenderScale = Mathf.Min(profile.renderScale, CurrentRenderScale + scaleStepUp);
                presetManager.ApplyDynamicRenderScale(CurrentRenderScale);
                _cooldown = 2.0f;
            }
        }
    }
}
