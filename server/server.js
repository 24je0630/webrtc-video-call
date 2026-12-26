
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);

const allowedOrigins = (
    process.env.FRONTEND_URL ||
    "http://localhost:5173"
)
    .split(",")
    .map(origin => origin.trim().replace(/\/$/, ""));

app.use(cors({
    origin: allowedOrigins
}));

app.use(express.json());

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"]
    }
});

app.get("/", (req, res) => {
    res.send("WebRTC Video Call Server Running");
});

io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join-room", async (roomId, acknowledge) => {
        console.log("JOIN ROOM EVENT RECEIVED:", roomId);
        console.log("Room ID type:", typeof roomId);

        try {
            if (!roomId || typeof roomId !== "string" || !roomId.trim()) {
                if (typeof acknowledge === "function") {
                    acknowledge({
                        success: false,
                        message: "Invalid room ID"
                    });
                }
                return;
            }

            roomId = roomId.trim();

            const previousRoom = socket.data.roomId;

            if (previousRoom) {
                socket.to(previousRoom).emit("user-left", socket.id);
                socket.leave(previousRoom);
            }

            await socket.join(roomId);
            socket.data.roomId = roomId;

            const clients = await io.in(roomId).fetchSockets();

            const otherUsers = clients
                .filter(client => client.id !== socket.id)
                .map(client => client.id);

            socket.emit("room-joined", {
                roomId,
                users: otherUsers
            });

            socket.to(roomId).emit("user-joined", socket.id);

            console.log(socket.id, "joined room:", roomId);
            console.log("Users in room:", clients.length);

            if (typeof acknowledge === "function") {
                acknowledge({
                    success: true,
                    roomId,
                    users: otherUsers
                });
            }

        } catch (error) {
            console.error("JOIN ROOM ERROR:", error);

            if (typeof acknowledge === "function") {
                acknowledge({
                    success: false,
                    message: "Failed to join room"
                });
            }
        }
    });

    socket.on("offer", ({ roomId, offer }) => {
        if (socket.data.roomId !== roomId) return;

        socket.to(roomId).emit("offer", {
            offer,
            from: socket.id
        });
    });

    socket.on("answer", ({ roomId, answer }) => {
        if (socket.data.roomId !== roomId) return;

        socket.to(roomId).emit("answer", {
            answer,
            from: socket.id
        });
    });

    socket.on("ice-candidate", ({ roomId, candidate }) => {
        if (socket.data.roomId !== roomId) return;

        socket.to(roomId).emit("ice-candidate", {
            candidate,
            from: socket.id
        });
    });

    socket.on("leave-room", () => {
        const roomId = socket.data.roomId;

        if (roomId) {
            socket.to(roomId).emit("user-left", socket.id);
            socket.leave(roomId);

            delete socket.data.roomId;

            console.log(socket.id, "left room:", roomId);
        }
    });

    socket.on("disconnect", () => {
        const roomId = socket.data.roomId;

        if (roomId) {
            socket.to(roomId).emit("user-left", socket.id);
        }

        console.log("User disconnected:", socket.id);
    });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
