
import { useEffect, useState } from "react";
import socket from "./socket/socket";
import VideoCall from "./components/videocall";

function App() {
    const [roomId, setRoomId] = useState("");
    const [joined, setJoined] = useState(false);
    const [users, setUsers] = useState([]);

    useEffect(() => {
        const handleConnect = () => {
            console.log("Connected to backend:", socket.id);
        };

        const handleConnectError = (error) => {
            console.error("Socket connection error:", error.message);
        };

        const handleRoomJoined = (data) => {
            console.log("Room joined successfully:", data);

            setJoined(true);
            setUsers(data.users || []);
        };

        const handleUserJoined = (userId) => {
            console.log("New user joined:", userId);

            setUsers((prev) => {
                if (prev.includes(userId)) return prev;
                return [...prev, userId];
            });
        };

        const handleUserLeft = (userId) => {
            console.log("User left:", userId);

            setUsers((prev) =>
                prev.filter((id) => id !== userId)
            );
        };

        socket.on("connect", handleConnect);
        socket.on("connect_error", handleConnectError);
        socket.on("room-joined", handleRoomJoined);
        socket.on("user-joined", handleUserJoined);
        socket.on("user-left", handleUserLeft);

        if (socket.connected) {
            console.log("Already connected:", socket.id);
        }

        return () => {
            socket.off("connect", handleConnect);
            socket.off("connect_error", handleConnectError);
            socket.off("room-joined", handleRoomJoined);
            socket.off("user-joined", handleUserJoined);
            socket.off("user-left", handleUserLeft);
        };
    }, []);

    const joinRoom = () => {
        console.log("Join button clicked");
        console.log("Socket connected:", socket.connected);
        console.log("Socket ID:", socket.id);
        console.log("Room ID:", roomId);

        if (!roomId.trim()) {
            console.log("Room ID is empty");
            return;
        }

        if (!socket.connected) {
            console.error("Socket is not connected!");
            return;
        }

        socket.emit("join-room", roomId.trim(), (response) => {
            console.log("Join acknowledgement:", response);

            if (!response || !response.success) {
                console.error(
                    "Failed to join room:",
                    response?.message || "No acknowledgement received"
                );
            }
        });
    };

    const leaveRoom = () => {
        socket.emit("leave-room");

        setJoined(false);
        setUsers([]);
    };

    return (
        <div>
            <h1>WebRTC Video Calling App</h1>

            {!joined ? (
                <div>
                    <input
                        type="text"
                        placeholder="Enter Room ID"
                        value={roomId}
                        onChange={(e) => setRoomId(e.target.value)}
                    />

                    <button onClick={joinRoom}>
                        Join Room
                    </button>
                </div>
            ) : (
                <div>
                    <h2>Room: {roomId}</h2>

                    <h3>Connected Users: {users.length + 1}</h3>

                    <ul>
                        <li>You: {socket.id}</li>

                        {users.map((id) => (
                            <li key={id}>{id}</li>
                        ))}
                    </ul>

                    <VideoCall roomId={roomId} />

                    <button onClick={leaveRoom}>
                        Leave Room
                    </button>
                </div>
            )}
        </div>
    );
}

export default App;
