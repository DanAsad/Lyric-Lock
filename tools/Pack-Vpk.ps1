# Packs a folder into a single-file VPK (version 2).
# Usage: .\Pack-Vpk.ps1 -Source <folder> -Output <name_dir.vpk>
param(
    [Parameter(Mandatory)] [string] $Source,
    [Parameter(Mandatory)] [string] $Output
)
$ErrorActionPreference = 'Stop'

if (-not ('DlLyrics.VpkWriter' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace DlLyrics {
    public static class VpkWriter {
        static uint Crc32(byte[] data) {
            uint crc = 0xFFFFFFFF;
            foreach (byte b in data) {
                crc ^= b;
                for (int i = 0; i < 8; i++) crc = (crc & 1) != 0 ? (crc >> 1) ^ 0xEDB88320 : crc >> 1;
            }
            return ~crc;
        }

        static void Str(BinaryWriter w, string s) { w.Write(Encoding.UTF8.GetBytes(s)); w.Write((byte)0); }

        public static int Pack(string source, string output) {
            string root = Path.GetFullPath(source).TrimEnd('\\') + "\\";
            var files = Directory.GetFiles(root, "*", SearchOption.AllDirectories)
                .Select(f => f.Substring(root.Length).Replace('\\', '/').ToLowerInvariant())
                .OrderBy(f => f, StringComparer.Ordinal).ToList();
            if (files.Count == 0) throw new InvalidOperationException("Nothing to pack in " + root);

            var tree = new MemoryStream();
            var data = new MemoryStream();
            var w = new BinaryWriter(tree);
            foreach (var ext in files.GroupBy(f => Path.GetExtension(f).TrimStart('.'))) {
                if (ext.Key == "") throw new InvalidOperationException("File without extension: " + ext.First());
                Str(w, ext.Key);
                foreach (var dir in ext.GroupBy(f => f.Contains("/") ? f.Substring(0, f.LastIndexOf('/')) : " ")) {
                    Str(w, dir.Key);
                    foreach (var f in dir) {
                        byte[] bytes = File.ReadAllBytes(root + f.Replace('/', '\\'));
                        Str(w, Path.GetFileNameWithoutExtension(f));
                        w.Write(Crc32(bytes));
                        w.Write((ushort)0);
                        w.Write((ushort)0x7FFF);
                        w.Write((uint)data.Position);
                        w.Write((uint)bytes.Length);
                        w.Write((ushort)0xFFFF);
                        data.Write(bytes, 0, bytes.Length);
                    }
                    w.Write((byte)0);
                }
                w.Write((byte)0);
            }
            w.Write((byte)0);

            byte[] treeBytes = tree.ToArray(), dataBytes = data.ToArray();
            var all = new MemoryStream();
            var o = new BinaryWriter(all);
            o.Write(0x55AA1234u);
            o.Write(2u);
            o.Write((uint)treeBytes.Length);
            o.Write((uint)dataBytes.Length);
            o.Write(0u);
            o.Write(48u);
            o.Write(0u);
            o.Write(treeBytes);
            o.Write(dataBytes);
            using (var md5 = MD5.Create()) {
                o.Write(md5.ComputeHash(treeBytes));
                o.Write(md5.ComputeHash(new byte[0]));
                o.Write(md5.ComputeHash(all.ToArray()));
            }
            File.WriteAllBytes(output, all.ToArray());
            return files.Count;
        }
    }
}
'@
}

$out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
$count = [DlLyrics.VpkWriter]::Pack((Resolve-Path $Source).ProviderPath, $out)
"Packed $count file(s) into $out"
