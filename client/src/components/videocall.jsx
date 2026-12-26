
import {
    LiveKitRoom,
    RoomAudioRenderer,
    useTracks,
    VideoTrack,
    useParticipants,
    ControlBar,
} from "@livekit/components-react";

import { Track } from "livekit-client";
import "@livekit/components-styles";

function ParticipantGrid() {
    const participants = useParticipants();

    const tracks = useTracks([
        { source: Track.Source.Camera, withPlaceholder: true },
    ]);

    const count = participants.length;

    return (
        <div
            style={{
                display: "grid",
                gridTemplateColumns:
                    count <= 1
                        ? "1fr"
                        : count <= 4
                        ? "repeat(2, 1fr)"
                        : "repeat(3, 1fr)",
                gap: "12px",
                padding: "12px",
                width: "100%",
                height: "100%",
                boxSizing: "border-box",
                overflowY: "auto",
            }}
        >
            {tracks.map((track) => (
                <div
                    key={`${track.participant.identity}-${track.source}`}
                    style={{
                        background: "#222",
                        borderRadius: "12px",
                        overflow: "hidden",
                        position: "relative",
                        aspectRatio: "16 / 9",
                        minHeight: "150px",
                    }}
                >
                    <VideoTrack
                        trackRef={track}
                        style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                        }}
                    />

                    <div
                        style={{
                            position: "absolute",
                            bottom: "10px",
                            left: "10px",
                            color: "white",
                            background: "rgba(0,0,0,0.6)",
                            padding: "5px 10px",
                            borderRadius: "6px",
                        }}
                    >
                        {track.participant.name ||
                            track.participant.identity}
                    </div>
                </div>
            ))}
        </div>
    );
}

function VideoCall({ roomId, token, serverUrl, onLeave }) {
    return (
        <div
            style={{
                width: "100%",
                height: "85vh",
                display: "flex",
                flexDirection: "column",
            }}
        >
            <h2>Room ID: {roomId}</h2>

            <LiveKitRoom
                video={true}
                audio={true}
                token={token}
                serverUrl={serverUrl}
                connect={true}
                onDisconnected={onLeave}
                onError={(error) => {
                    console.error("LiveKit error:", error);
                }}
                style={{
                    flex: 1,
                    minHeight: 0,
                    background: "#111",
                }}
            >
                <ParticipantGrid />

                <RoomAudioRenderer />

                <ControlBar />
            </LiveKitRoom>
        </div>
    );
}

export default VideoCall;
