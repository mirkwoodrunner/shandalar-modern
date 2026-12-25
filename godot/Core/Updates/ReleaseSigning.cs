using System;
using System.Security.Cryptography;

namespace ShandalarModern.Updates;

/// <summary>
/// The signature on a release's manifest: ECDSA on P-256 with SHA-256. The private key stays on the
/// computer that makes releases. The game holds the public half (<see cref="ReleaseKey"/>).
/// </summary>
public static class ReleaseSigning
{
    private const DSASignatureFormat Format = DSASignatureFormat.IeeeP1363FixedFieldConcatenation;

    public static (string Private, string Public) NewKey()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        return (key.ExportPkcs8PrivateKeyPem(), key.ExportSubjectPublicKeyInfoPem());
    }

    /// <summary>The signature, in base64.</summary>
    public static string Sign(byte[] data, string privateKey)
    {
        using var key = ECDsa.Create();
        key.ImportFromPem(privateKey);
        return Convert.ToBase64String(key.SignData(data, HashAlgorithmName.SHA256, Format));
    }

    /// <summary>False, never an exception, for a key or signature that can't be read. An empty key trusts nothing.</summary>
    public static bool Verify(byte[] data, string signature, string publicKey)
    {
        if (string.IsNullOrWhiteSpace(signature) || string.IsNullOrWhiteSpace(publicKey)) return false;
        try
        {
            using var key = ECDsa.Create();
            key.ImportFromPem(publicKey);
            return key.VerifyData(data, Convert.FromBase64String(signature.Trim()), HashAlgorithmName.SHA256, Format);
        }
        catch (Exception e) when (e is FormatException or ArgumentException or CryptographicException) { return false; }
    }

    public static bool IsPair(string privateKey, string publicKey)
    {
        byte[] probe = [1, 2, 3, 4];
        return Verify(probe, Sign(probe, privateKey), publicKey);
    }
}
