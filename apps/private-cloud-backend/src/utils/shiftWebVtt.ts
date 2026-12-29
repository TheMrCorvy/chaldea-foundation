const cueTiming = /^((?:\d+:)?\d{2}:\d{2}\.\d{3})[ \t]+-->[ \t]+((?:\d+:)?\d{2}:\d{2}\.\d{3})(.*)$/;

function toMilliseconds(timestamp: string): number {
    const seconds = timestamp.split(':').reduce((total, part) => total * 60 + Number(part), 0);
    return Math.round(seconds * 1000);
}

function formatTimestamp(ms: number): string {
    const hours = Math.floor(ms / 3600000);
    const minutes = Math.floor(ms / 60000) % 60;
    const seconds = Math.floor(ms / 1000) % 60;
    const time = [hours, minutes, seconds].map(part => String(part).padStart(2, '0')).join(':');
    return `${time}.${String(ms % 1000).padStart(3, '0')}`;
}

// Direct MP4 Cast starts its playback clock at zero even when the source starts mid-episode.
export default function shiftWebVtt(vtt: string, start: number): string {
    if (!Number.isFinite(start) || start <= 0) return vtt;

    const offset = Math.round(start * 1000);
    const [header, ...blocks] = vtt.replace(/\r\n/g, '\n').split(/\n{2,}/);
    const shifted: string[] = [];

    for (const block of blocks) {
        const lines = block.split('\n');
        const index = lines[0].includes('-->') ? 0 : 1; // Optional cue identifier
        const timing = lines[index]?.match(cueTiming);
        if (!timing || /^NOTE(?:\s|$)/.test(block)) {
            shifted.push(block);
            continue;
        }

        const [, from, to, settings] = timing;
        const end = toMilliseconds(to) - offset;
        if (end <= 0) continue;

        const begin = Math.max(0, toMilliseconds(from) - offset);
        lines[index] = `${formatTimestamp(begin)} --> ${formatTimestamp(end)}${settings}`;
        shifted.push(lines.join('\n'));
    }

    return header + '\n\n' + shifted.join('\n\n');
}
