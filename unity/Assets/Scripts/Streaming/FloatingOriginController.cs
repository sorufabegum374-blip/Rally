using System;
using Unity.Mathematics;
using UnityEngine;

namespace EarthHorizon.Streaming
{
    /// <summary>
    /// Prevents floating-point precision jitter across Earth-scale open worlds by
    /// recentering the active world root whenever the player drifts beyond thresholdMeters.
    /// </summary>
    public sealed class FloatingOriginController : MonoBehaviour
    {
        [SerializeField] private Transform playerTransform;
        [SerializeField] private Transform[] shiftedRoots;
        [SerializeField] private float thresholdMeters = 2000f;

        public double3 OriginOffset { get; private set; } = double3.zero;
        public event Action<Vector3> OnOriginShifted;

        private void LateUpdate()
        {
            if (playerTransform == null) return;

            Vector3 p = playerTransform.position;
            float horizDistSq = p.x * p.x + p.z * p.z;
            if (horizDistSq < thresholdMeters * thresholdMeters) return;

            Vector3 shift = new Vector3(p.x, 0f, p.z);
            OriginOffset += new double3(shift.x, 0d, shift.z);

            playerTransform.position -= shift;
            if (shiftedRoots != null)
            {
                for (int i = 0; i < shiftedRoots.Length; i++)
                {
                    if (shiftedRoots[i] != null)
                    {
                        shiftedRoots[i].position -= shift;
                    }
                }
            }

            OnOriginShifted?.Invoke(shift);
        }

        public Vector3 ToAbsolutePosition(Vector3 localPos)
        {
            return new Vector3(
                (float)(localPos.x + OriginOffset.x),
                localPos.y,
                (float)(localPos.z + OriginOffset.z)
            );
        }

        public Vector3 ToLocalPosition(Vector3 absolutePos)
        {
            return new Vector3(
                (float)(absolutePos.x - OriginOffset.x),
                absolutePos.y,
                (float)(absolutePos.z - OriginOffset.z)
            );
        }

        public void ResetOrigin()
        {
            OriginOffset = double3.zero;
        }
    }
}
