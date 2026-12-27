
import {
    LiveKitRoom,
    RoomAudioRenderer,
    useTracks,
    VideoTrack,
    useParticipants,
    useLocalParticipant,
    useRoomContext,
} from "@livekit/components-react";

import { useRef, useState } from "react";
import { Track } from "livekit-client";
import "@livekit/components-styles";

// Participant video grid
function ParticipantGrid() {
    const participants = useParticipants();

    const tracks = useTracks([
        { source: Track.Source.Camera, withPlaceholder: true },
        { source: Track.Source.ScreenShare, withPlaceholder: false },
    ]);

    const count = tracks.length;

    const columns =
        count <= 1 ? 1 : count <= 4 ? 2 : 3;

    return (
        <div
            className="participant-grid"
            style={{
                display: "grid",
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gridAutoRows: "minmax(0, 1fr)",
                gap: "8px",
                padding: "8px",
                width: "100%",
                height: "100%",
                minHeight: 0,
                minWidth: 0,
                boxSizing: "border-box",
                overflow: "hidden",
                alignContent: "stretch",
                justifyContent: "stretch",
            }}
        >
            {tracks.map((track) => {
                const participant = track.participant;

                const isScreenShare =
                    track.source === Track.Source.ScreenShare;

                const participantName =
                    participant.name || participant.identity;

                const cameraEnabled = participant.isCameraEnabled;

                const hasVideo =
                    !!track.publication?.track &&
                    (isScreenShare || cameraEnabled);

                return (
                    <div
                        key={`${participant.identity}-${track.source}`}
                        className="participant-tile"
                        style={{
                            background: "#222",
                            borderRadius: "12px",
                            overflow: "hidden",
                            position: "relative",
                            minHeight: 0,
                            minWidth: 0,
                            width: "100%",
                            height: "100%",
                        }}
                    >
                        {hasVideo ? (
                            <VideoTrack
                                trackRef={track}
                                style={{
                                    width: "100%",
                                    height: "100%",
                                }}
                            />
                        ) : (
                            <div
                                style={{
                                    position: "absolute",
                                    inset: 0,
                                    display: "flex",
                                    justifyContent: "center",
                                    alignItems: "center",
                                    background: "#222",
                                }}
                            >
                                <div
                                    style={{
                                        width: "clamp(55px, 12vw, 110px)",
                                        height: "clamp(55px, 12vw, 110px)",
                                        borderRadius: "50%",
                                        background: "#5265a8",
                                        display: "flex",
                                        justifyContent: "center",
                                        alignItems: "center",
                                        color: "white",
                                        fontSize: "clamp(26px, 6vw, 48px)",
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
                                bottom: "8px",
                                left: "8px",
                                color: "white",
                                background: "rgba(0,0,0,0.7)",
                                padding: "5px 8px",
                                borderRadius: "6px",
                                fontSize: "12px",
                                maxWidth: "85%",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                zIndex: 2,
                            }}
                        >
                            {participantName}
                            {isScreenShare ? " (Sharing)" : ""}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

// Meeting controls
function MeetingControls() {
    const {
        localParticipant,
        isCameraEnabled,
        isMicrophoneEnabled,
        isScreenShareEnabled,
    } = useLocalParticipant();

    const room = useRoomContext();

    const [micBusy, setMicBusy] = useState(false);
    const [cameraBusy, setCameraBusy] = useState(false);
    const [screenBusy, setScreenBusy] = useState(false);

    const micLock = useRef(false);
    const cameraLock = useRef(false);
    const screenLock = useRef(false);

    const toggleMic = async () => {
        if (micLock.current) return;

        micLock.current = true;
        setMicBusy(true);

        try {
            await localParticipant.setMicrophoneEnabled(
                !isMicrophoneEnabled
            );
        } catch (error) {
            console.error("Microphone error:", error);
        } finally {
            micLock.current = false;
            setMicBusy(false);
        }
    };

    const toggleCamera = async () => {
        if (cameraLock.current) return;

        cameraLock.current = true;
        setCameraBusy(true);

        try {
            await localParticipant.setCameraEnabled(
                !isCameraEnabled
            );
        } catch (error) {
            console.error("Camera error:", error);
        } finally {
            cameraLock.current = false;
            setCameraBusy(false);
        }
    };

    const toggleScreenShare = async () => {
        if (screenLock.current) return;

        screenLock.current = true;
        setScreenBusy(true);

        try {
            await localParticipant.setScreenShareEnabled(
                !isScreenShareEnabled
            );
        } catch (error) {
            console.error("Screen sharing error:", error);
        } finally {
            screenLock.current = false;
            setScreenBusy(false);
        }
    };

    const buttonStyle = {
        border: "none",
        borderRadius: "12px",
        padding: "12px 8px",
        minWidth: 0,
        flex: 1,
        color: "white",
        fontSize: "12px",
        fontWeight: "600",
        cursor: "pointer",
    };

    return (
        <div className="meeting-controls">
            <button
                disabled={micBusy}
                onClick={toggleMic}
                style={{
                    ...buttonStyle,
                    background: isMicrophoneEnabled
                        ? "#383838"
                        : "#b45309",
                }}
            >
                {micBusy
                    ? "Wait..."
                    : isMicrophoneEnabled
                    ? "🎙 Mic On"
                    : "🔇 Mic Off"}
            </button>

            <button
                disabled={cameraBusy}
                onClick={toggleCamera}
                style={{
                    ...buttonStyle,
                    background: isCameraEnabled
                        ? "#383838"
                        : "#b45309",
                }}
            >
                {cameraBusy
                    ? "Wait..."
                    : isCameraEnabled
                    ? "📷 Camera On"
                    : "📷 Camera Off"}
            </button>

            <button
                disabled={screenBusy}
                onClick={toggleScreenShare}
                style={{
                    ...buttonStyle,
                    background: isScreenShareEnabled
                        ? "#2563eb"
                        : "#383838",
                }}
            >
                {screenBusy
                    ? "Wait..."
                    : isScreenShareEnabled
                    ? "Sharing"
                    : "🖥 Share"}
            </button>

            <button
                onClick={() => room.disconnect()}
                style={{
                    ...buttonStyle,
                    background: "#dc2626",
                }}
            >
                ☎ End
            </button>
        </div>
    );
}

// Main video call
function VideoCall({ roomId, token, serverUrl, onLeave }) {
    return (
        <>
            <style>{`
                html, body, #root {
                    width: 100%;
                    height: 100%;
                    margin: 0;
                    padding: 0;
                }

                body {
                    overflow: hidden;
                    background: #111;
                }

                .video-call-container {
                    position: fixed;
                    inset: 0;
                    width: 100vw;
                    height: 100dvh;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    background: #111;
                    z-index: 100;
                }

                .video-room {
                    flex: 1;
                    min-height: 0;
                    min-width: 0;
                    width: 100%;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                }

                .video-grid-wrapper {
                    flex: 1;
                    min-height: 0;
                    min-width: 0;
                    width: 100%;
                    height: 100%;
                    overflow: hidden;
                }

                .participant-grid {
                    align-content: stretch;
                    justify-content: stretch;
                }

                .participant-tile .lk-video-track {
                    position: absolute !important;
                    inset: 0 !important;
                    width: 100% !important;
                    height: 100% !important;
                }

                .participant-tile video {
                    width: 100% !important;
                    height: 100% !important;
                    object-fit: cover !important;
                }

                .meeting-controls {
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    gap: 8px;
                    padding: 12px 10px;
                    background: #181818;
                    border-top: 1px solid #333;
                    flex-shrink: 0;
                    width: 100%;
                    box-sizing: border-box;
                    z-index: 5;
                }

                @media (max-width: 600px) {
                    .participant-grid {
                        grid-template-columns:
                            repeat(2, minmax(0, 1fr)) !important;
                    }

                    .participant-grid:has(.participant-tile:only-child) {
                        grid-template-columns: minmax(0, 1fr) !important;
                    }

                    .meeting-controls {
                        gap: 5px;
                        padding: 10px 6px;
                        padding-bottom:
                            max(10px, env(safe-area-inset-bottom));
                    }

                    .meeting-controls button {
                        padding: 12px 3px !important;
                        font-size: 11px !important;
                    }
                }
            `}</style>

            <div className="video-call-container">
                <div
                    style={{
                        color: "white",
                        textAlign: "center",
                        padding: "8px",
                        flexShrink: 0,
                    }}
                >
                    <div style={{ fontSize: "18px", fontWeight: "600" }}>
                        WebRTC Group Video Call
                    </div>

                    <div style={{ fontSize: "12px", marginTop: "4px" }}>
                        Room ID: {roomId}
                    </div>
                </div>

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
                        minWidth: 0,
                        width: "100%",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                        background: "#111",
                    }}
                >
                    <div className="video-grid-wrapper">
                        <ParticipantGrid />
                    </div>

                    <RoomAudioRenderer />

                    <MeetingControls />
                </LiveKitRoom>
            </div>
        </>
    );
}

export default VideoCall;
