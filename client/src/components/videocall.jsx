
import {
    LiveKitRoom,
    RoomAudioRenderer,
    useTracks,
    VideoTrack,
    useParticipants,
    useLocalParticipant,
    useRoomContext,
} from "@livekit/components-react";

import { Track } from "livekit-client";
import "@livekit/components-styles";

// Video grid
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
                alignContent: "start",
            }}
        >
            {tracks.map((track) => {
                const participant = track.participant;

                const participantName =
                    participant.name || participant.identity;

                const cameraEnabled = participant.isCameraEnabled;

                return (
                    <div
                        key={`${participant.identity}-${track.source}`}
                        style={{
                            background: "#222",
                            borderRadius: "12px",
                            overflow: "hidden",
                            position: "relative",
                            aspectRatio: "16 / 9",
                            minHeight: "120px",
                        }}
                    >
                        {cameraEnabled && track.publication?.track ? (
                            <VideoTrack
                                trackRef={track}
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    objectFit: "cover",
                                }}
                            />
                        ) : (
                            <div
                                style={{
                                    width: "100%",
                                    height: "100%",
                                    display: "flex",
                                    justifyContent: "center",
                                    alignItems: "center",
                                    background: "#222",
                                }}
                            >
                                <div
                                    style={{
                                        width: "110px",
                                        height: "110px",
                                        maxWidth: "65%",
                                        maxHeight: "65%",
                                        borderRadius: "50%",
                                        background: "#5265a8",
                                        display: "flex",
                                        justifyContent: "center",
                                        alignItems: "center",
                                        color: "white",
                                        fontSize: "48px",
                                        fontWeight: "600",
                                    }}
                                >
                                    {participantName
                                        .trim()
                                        .charAt(0)
                                        .toUpperCase() || "?"}
                                </div>
                            </div>
                        )}

                        <div
                            style={{
                                position: "absolute",
                                bottom: "10px",
                                left: "10px",
                                color: "white",
                                background: "rgba(0,0,0,0.6)",
                                padding: "5px 10px",
                                borderRadius: "6px",
                                fontSize: "13px",
                            }}
                        >
                            {participantName}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

// Custom meeting controls
function MeetingControls() {
    const {
        localParticipant,
        isCameraEnabled,
        isMicrophoneEnabled,
    } = useLocalParticipant();

    const room = useRoomContext();

    const buttonStyle = {
        border: "none",
        borderRadius: "30px",
        padding: "12px 20px",
        fontSize: "14px",
        fontWeight: "600",
        cursor: "pointer",
        minWidth: "110px",
    };

    return (
        <div
            style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: "14px",
                flexWrap: "wrap",
                padding: "12px",
                background: "#181818",
                borderTop: "1px solid #333",
            }}
        >
            <button
                onClick={async () => {
                    try {
                        await localParticipant.setMicrophoneEnabled(
                            !isMicrophoneEnabled
                        );
                    } catch (error) {
                        console.error("Microphone toggle failed:", error);
                    }
                }}
                style={{
                    ...buttonStyle,
                    background: isMicrophoneEnabled
                        ? "#383838"
                        : "#b45309",
                    color: "white",
                }}
            >
                {isMicrophoneEnabled ? "🎙 Mic On" : "🔇 Mic Off"}
            </button>

            <button
                onClick={async () => {
                    try {
                        await localParticipant.setCameraEnabled(
                            !isCameraEnabled
                        );
                    } catch (error) {
                        console.error("Camera toggle failed:", error);
                    }
                }}
                style={{
                    ...buttonStyle,
                    background: isCameraEnabled
                        ? "#383838"
                        : "#b45309",
                    color: "white",
                }}
            >
                {isCameraEnabled ? "📷 Camera On" : "📷 Camera Off"}
            </button>

            <button
                onClick={() => room.disconnect()}
                style={{
                    ...buttonStyle,
                    background: "#dc2626",
                    color: "white",
                }}
            >
                ☎ Leave Room
            </button>
        </div>
    );
}

// Main video call component
function VideoCall({ roomId, token, serverUrl, onLeave }) {
    return (
        <div
            style={{
                width: "100%",
                height: "100vh",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                background: "#111",
            }}
        >
            <h2
                style={{
                    color: "white",
                    margin: "8px 12px",
                    flexShrink: 0,
                }}
            >
                Room ID: {roomId}
            </h2>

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
                    display: "flex",
                    flexDirection: "column",
                    background: "#111",
                }}
            >
                <div
                    style={{
                        flex: 1,
                        minHeight: 0,
                        overflow: "hidden",
                    }}
                >
                    <ParticipantGrid />
                </div>

                <RoomAudioRenderer />

                <div style={{ flexShrink: 0 }}>
                    <MeetingControls />
                </div>
            </LiveKitRoom>
        </div>
    );
}

export default VideoCall;
