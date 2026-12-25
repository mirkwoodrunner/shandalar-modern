namespace ShandalarModern;

/// <summary>A scene that sends the player into duels and waits for them outside the tree.</summary>
public interface IJourney
{
    /// <summary>Set while it is only out of the tree, not gone.</summary>
    bool Away { set; }

    /// <summary>Ends it for good.</summary>
    void End();
}
