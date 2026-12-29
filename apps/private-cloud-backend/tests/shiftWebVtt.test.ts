import shiftWebVtt from '../src/utils/shiftWebVtt';

describe('shiftWebVtt', () => {
    const subtitles = 'WEBVTT\r\n\r\n00:00.000 --> 00:01.000\r\nHello\r\n';

    it.each([0, -1, NaN, Infinity])('preserves the original file for start=%s', start => {
        expect(shiftWebVtt(subtitles, start)).toBe(subtitles);
    });

    it('drops finished cues, clips the current cue and shifts later cues for a 01:15:37 Cast start', () => {
        const vtt = [
            'WEBVTT - Español',
            '',
            '01:15:35.000 --> 01:15:37.000',
            'Finished',
            '',
            'cue-2',
            '01:15:36.500 --> 01:15:38.250 align:start line:80%',
            '<i>Visible</i>',
            'Second line',
            '',
            '01:15:39.500 --> 01:15:40.000',
            'Later',
        ].join('\r\n');

        expect(shiftWebVtt(vtt, 4537)).toBe(
            [
                'WEBVTT - Español',
                '',
                'cue-2',
                '00:00:00.000 --> 00:00:01.250 align:start line:80%',
                '<i>Visible</i>',
                'Second line',
                '',
                '00:00:02.500 --> 00:00:03.000',
                'Later',
            ].join('\n')
        );
    });

    it('handles fractional starts, minute timestamps and hour boundaries', () => {
        const vtt = 'WEBVTT\n\n01:00.025 --> 01:01:00.125\nText';
        expect(shiftWebVtt(vtt, 59.875)).toBe('WEBVTT\n\n00:00:00.150 --> 01:00:00.250\nText');
    });

    it('keeps a WebVTT header when no cues remain', () => {
        expect(shiftWebVtt(subtitles, 2)).toBe('WEBVTT\n\n');
    });
});
