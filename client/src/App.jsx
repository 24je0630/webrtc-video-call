import { useEffect, useState } from "react";
import socket from "./socket/socket";
import VideoCall from "./components/videoCall";

function App() {
    const [roomId, setRoomId] = useState("");
    const [joined, setJoined] = useState(false);
    const [users, setUsers] = useState([]);

    useEffect(() => {
        const handleRoomJoined = (data) => {
            setJoined(true);
            setUsers(data.users);

            console.log("Joined room:", data.roomId);
            console.log("Existing users:", data.users);
        };

        const handleUserJoined = (userId) => {
            setUsers((prev) => [...prev, userId]);
            console.log("New user joined:", userId);
        };

        const handleUserLeft = (userId) => {
            setUsers((prev) => prev.filter((id) => id !== userId));
            console.log("User left:", userId);
        };

        socket.on("room-joined", handleRoomJoined);
        socket.on("user-joined", handleUserJoined);
        socket.on("user-left", handleUserLeft);

        return () => {
            socket.off("room-joined", handleRoomJoined);
            socket.off("user-joined", handleUserJoined);
            socket.off("user-left", handleUserLeft);
        };
    }, []);

    const joinRoom = () => {
        if (!roomId.trim()) return;
        socket.emit("join-room", roomId.trim());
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