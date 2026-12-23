using System.IO;
using System.Text;

namespace ShandalarModern.Overworld;

/// <summary>The file of the one saved campaign.</summary>
public sealed class CampaignFile(string path)
{
    public bool Exists => File.Exists(path);

    public string Read() => File.ReadAllText(path);

    /// <summary>Replaces the save in one step, so a crash or a full disk leaves the old one whole.</summary>
    public void Write(string text)
    {
        var fresh = path + ".new";
        using (var file = File.Create(fresh))
        {
            file.Write(Encoding.UTF8.GetBytes(text));
            file.Flush(flushToDisk: true);
        }
        File.Move(fresh, path, overwrite: true);
    }

    public void Delete() => File.Delete(path);
}
