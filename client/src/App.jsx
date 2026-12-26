
import { useState } from "react";
import VideoCall from "./components/videocall";

const API_URL =
    import.meta.env.VITE_SIGNALING_SERVER_URL ||
    "http://localhost:5000";

function App() {
    const [roomId, setRoomId] = useState("");
    const [participantName, setParticipantName] = useState("");
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const joinRoom = async () => {
        if (!roomId.trim() || !participantName.trim()) {
            setError("Enter both room ID and participant name.");
            return;
        }

        try {
            setLoading(true);
            setError("");

            const response = await fetch(`${API_URL}/get-token`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    roomName: roomId.trim(),
                    participantName: participantName.trim(),
                }),
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Unable to join room");
            }

            setSession(data);
        } catch (err) {
            console.error("JOIN ROOM ERROR:", err);
            setError(err.message || "Something went wrong");
        } finally {
            setLoading(false);
        }
    };

    const leaveRoom = () => {
        setSession(null);
    };

    return (
        <div style={{ padding: "20px", textAlign: "center" }}>
            <h1>WebRTC Group Video Call</h1>

            {!session ? (
                <div>
                    <input
                        type="text"
                        placeholder="Enter Room ID"
                        value={roomId}
                        onChange={(e) => setRoomId(e.target.value)}
                    />

                    <br /><br />

                    <input
                        type="text"
                        placeholder="Enter Your Name"
                        value={participantName}
                        onChange={(e) => setParticipantName(e.target.value)}
                    />

                    <br /><br />

                    <button onClick={joinRoom} disabled={loading}>
                        {loading ? "Joining..." : "Join Room"}
                    </button>

                    {error && (
                        <p style={{ color: "red" }}>
                            {error}
                        </p>
                    )}
                </div>
            ) : (
                <VideoCall
                    roomId={session.roomName}
                    token={session.token}
                    serverUrl={session.serverUrl}
                    onLeave={leaveRoom}
                />
            )}
        </div>
    );
}

export default App;
