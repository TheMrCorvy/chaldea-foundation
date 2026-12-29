import { act, fireEvent, render, screen } from "@testing-library/react";
import V2SecureVideoPlayer from ".";

jest.mock("../PrevNextEpisode", () => () => null);

class MediaInfo {
    tracks?: { trackContentId: string }[];

    constructor(
        public contentId: string,
        public contentType: string
    ) {}
}

class LoadRequest {
    activeTrackIds?: number[];

    constructor(public media: MediaInfo) {}
}

const renderPlayer = () => {
    const loadMedia = jest
        .fn<Promise<void>, [LoadRequest]>()
        .mockResolvedValue();
    const playOrPause = jest.fn();
    const session = {
        getMediaSession: () => (loadMedia.mock.calls.length ? {} : null),
        loadMedia,
    };
    const context = {
        setOptions: jest.fn(),
        getCurrentSession: jest
            .fn<typeof session | null, []>(() => session)
            .mockReturnValueOnce(null),
        requestSession: jest.fn().mockResolvedValue(undefined),
    };
    Object.assign(window, {
        cast: {
            framework: {
                CastContext: { getInstance: () => context },
                RemotePlayer: jest.fn(),
                RemotePlayerController: jest.fn(() => ({ playOrPause })),
            },
        },
        chrome: {
            cast: {
                AutoJoinPolicy: { ORIGIN_SCOPED: "ORIGIN_SCOPED" },
                media: {
                    MediaInfo,
                    LoadRequest,
                    Track: jest.fn(),
                    TrackType: { TEXT: "TEXT" },
                    TextTrackType: { SUBTITLES: "SUBTITLES" },
                },
            },
        },
        fetch: jest.fn().mockResolvedValue({ text: async () => "WEBVTT\n" }),
    });

    const { container } = render(
        <V2SecureVideoPlayer
            fileType="mkv"
            display_name="Episode & extras"
            path="/Series A"
            documentId="episode"
            parent="series"
            apiKey="test+key"
            nasBaseUrl="https://nas.example"
            languages_info={{
                duration: 7200,
                extractedAt: new Date(),
                audioTracks: [
                    {
                        language: "jpn",
                        trackIndex: 1,
                        globalIndex: 2,
                        codec: "aac",
                    },
                ],
                subtitleTracks: [
                    {
                        language: "spa",
                        trackIndex: 0,
                        globalIndex: 3,
                        codec: "subrip",
                    },
                ],
            }}
        />
    );

    const video = container.querySelector("video");
    if (!video) throw new Error("Missing V2 video element");
    const seek = (seconds: number) =>
        fireEvent.change(screen.getByRole("slider"), {
            target: { value: String(seconds) },
        });
    const cast = async () => {
        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: /Chromecast/ }));
        });
    };
    return { video, seek, cast, loadMedia, playOrPause };
};

describe("V2 casting from the web timeline", () => {
    const originalFetch = global.fetch;

    afterEach(() => {
        Reflect.deleteProperty(window, "cast");
        Reflect.deleteProperty(window, "chrome");
        global.fetch = originalFetch;
    });

    it("starts Direct MP4 and its subtitles at 01:15:37, with no receiver seek", async () => {
        const { video, seek, cast, loadMedia } = renderPlayer();
        seek(4537);
        expect(new URL(video.src).searchParams.get("start")).toBe("4537");
        expect(video.currentTime).toBe(0);
        await cast();

        const [request] = loadMedia.mock.calls[0];
        const url = new URL(request.media.contentId);
        expect(url.pathname).toBe("/api/v2/serve-episode");
        expect(url.searchParams.getAll("start")).toEqual(["4537"]);
        expect(url.searchParams.get("audioIndex")).toBe("1");
        expect(url.searchParams.get("fileName")).toBe("Episode & extras");
        expect(url.searchParams.get("apiKey")).toBe("test+key");
        expect(request).not.toHaveProperty("currentTime");
        expect(request.activeTrackIds).toEqual([1]);
        const subs = new URL(request.media.tracks![0].trackContentId);
        expect(subs.searchParams.get("start")).toBe("4537");
        expect(fetch).toHaveBeenCalledWith(
            expect.not.stringContaining("start=")
        );
    });

    it("reloads an active session at the absolute position, including backward seeks and zero", async () => {
        const { video, seek, cast, loadMedia, playOrPause } = renderPlayer();
        seek(4537);
        await cast();
        await cast();
        video.currentTime = 2.5;
        fireEvent.timeUpdate(video);
        await cast();
        seek(90);
        await cast();
        seek(0);
        await cast();

        expect(playOrPause).not.toHaveBeenCalled();
        expect(
            loadMedia.mock.calls.map(([request]) =>
                new URL(request.media.contentId).searchParams.get("start")
            )
        ).toEqual(["4537", "4537", "4539.5", "90", "0"]);
    });

    it.each([
        ["HLS Playlist (V3)", "playlist.m3u8"],
        ["HLS Master (V3, legacy)", "master.m3u8"],
    ])(
        "preserves the timeline and play/pause behavior of %s",
        async (name, path) => {
            const { seek, cast, loadMedia, playOrPause } = renderPlayer();
            seek(4537);
            fireEvent.click(
                screen.getByText("Direct MP4 (V2)", { selector: "button" })
            );
            fireEvent.click(screen.getByRole("option", { name }));
            await cast();
            await cast();

            expect(loadMedia).toHaveBeenCalledTimes(1);
            const [{ media }] = loadMedia.mock.calls[0];
            expect(media.contentId).toContain(`/api/v3/serve-episode/${path}`);
            expect(media.contentId).not.toContain("start=");
            expect(media.tracks![0].trackContentId).not.toContain("start=");
            expect(playOrPause).toHaveBeenCalledTimes(1);
        }
    );
});
