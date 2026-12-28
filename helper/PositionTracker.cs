namespace LyricLock;

readonly record struct PositionSample(TimeSpan Position, DateTimeOffset UpdatedAt, bool Playing, double Rate, TimeSpan Duration);

/// <summary>
/// Turns Windows' occasional position reports into a steady clock. Players report on their own schedule, and some
/// say nothing on pause, resume or track change, so the last known position is carried forward between reports.
/// </summary>
sealed class PositionTracker
{
    // Reports this close to our own clock are jitter, not a seek. They are blended in so lines don't flicker.
    const double JitterMs = 300;
    const double Blend = 0.25;
    static readonly TimeSpan StaleAfter = TimeSpan.FromSeconds(2);

    string? track;
    PositionSample last;
    DateTimeOffset reportSeen;
    double anchorMs;
    DateTimeOffset anchorAt;
    bool guessed; // the anchor is our own estimate, so the next report replaces it outright

    public void Update(string currentTrack, PositionSample sample, DateTimeOffset now)
    {
        var first = track is null;
        var changedTrack = !first && track != currentTrack;
        var carried = first ? 0 : PositionMs(now);

        if (first || sample.Position != last.Position || sample.UpdatedAt != last.UpdatedAt)
        {
            var reported = sample.Position.TotalMilliseconds;
            // Some players leave the time stamp empty
            if (sample.Playing && sample.UpdatedAt.Year > 2000 && sample.UpdatedAt < now)
                reported += (now - sample.UpdatedAt).TotalMilliseconds * sample.Rate;

            var drift = reported - carried;
            var jitter = !first && !guessed && !changedTrack && last.Playing && sample.Playing && Math.Abs(drift) <= JitterMs;
            anchorMs = jitter ? carried + drift * Blend : reported;
            reportSeen = now;
            guessed = false;
        }
        else if (changedTrack && now - reportSeen > StaleAfter)
        {
            anchorMs = 0; // the last report belongs to the previous song
            guessed = true;
        }
        else
        {
            anchorMs = carried;
            guessed |= sample.Playing != last.Playing;
        }

        track = currentTrack;
        last = sample;
        anchorAt = now;
    }

    public double PositionMs(DateTimeOffset now)
    {
        var position = anchorMs + (last.Playing ? (now - anchorAt).TotalMilliseconds * last.Rate : 0);
        var end = last.Duration > TimeSpan.Zero ? last.Duration.TotalMilliseconds : double.MaxValue;
        return Math.Clamp(position, 0, end);
    }
}
