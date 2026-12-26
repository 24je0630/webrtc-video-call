
import {
    LiveKitRoom,
    VideoConference,
    RoomAudioRenderer,
} from "@livekit/components-react";

import "@livekit/components-styles";

function VideoCall({ roomId, token, serverUrl, onLeave }) {
    return (
        <div style={{ width: "100%", height: "80vh" }}>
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
                style={{ height: "100%" }}
            >
                <VideoConference />

                <RoomAudioRenderer />
            </LiveKitRoom>
        </div>
    );
}

export default VideoCall;
