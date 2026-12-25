namespace ShandalarModern.Updates;

/// <summary>
/// The public half of the key that signs releases. <c>npm run godot:release -- keygen</c> writes it here.
/// The private half is never in the repo. While this is empty, the game installs no update.
/// </summary>
public static class ReleaseKey
{
    public const string Public = "-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEcLlDhi7t3ecRKvJfSsdk1SwLSiJJ\nqi5iat9wMZ7WgDvnBODvJXseSa94hP0osT+G9aoUrlZYod4jel/uUFKsQg==\n-----END PUBLIC KEY-----";
}
