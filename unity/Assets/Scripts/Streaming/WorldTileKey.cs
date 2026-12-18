using System;

namespace EarthHorizon.Streaming
{
    public readonly struct WorldTileKey : IEquatable<WorldTileKey>
    {
        public readonly string RegionId;
        public readonly int GridX;
        public readonly int GridZ;

        public WorldTileKey(string regionId, int gridX, int gridZ)
        {
            RegionId = regionId ?? string.Empty;
            GridX = gridX;
            GridZ = gridZ;
        }

        public bool Equals(WorldTileKey other)
        {
            return GridX == other.GridX
                && GridZ == other.GridZ
                && string.Equals(RegionId, other.RegionId, StringComparison.Ordinal);
        }

        public override bool Equals(object obj) => obj is WorldTileKey other && Equals(other);

        public override int GetHashCode()
        {
            unchecked
            {
                int hash = 17;
                hash = hash * 31 + (RegionId != null ? RegionId.GetHashCode() : 0);
                hash = hash * 31 + GridX;
                hash = hash * 31 + GridZ;
                return hash;
            }
        }

        public int ChebyshevDistanceTo(WorldTileKey other)
        {
            int dx = Math.Abs(GridX - other.GridX);
            int dz = Math.Abs(GridZ - other.GridZ);
            return Math.Max(dx, dz);
        }

        public override string ToString() => $"{RegionId}[{GridX},{GridZ}]";
    }
}
