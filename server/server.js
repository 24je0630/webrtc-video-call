
const express = require("express");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();

const server = https.createServer(
    {
        key: fs.readFileSync(
            path.join(__dirname, "../certs/key.pem")
        ),
        cert: fs.readFileSync(
            path.join(__dirname, "../certs/cert.pem")
        )
    },
    app
);

const allowedOrigins = [
    "https://localhost:5173",
    "https://192.168.1.29:5173"
];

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
    res.send("HTTPS WebRTC Video Call Server Running");
});

io.on("connection", (socket) => {

    console.log("User connected:", socket.id);

    // Join room
    socket.on("join-room", async (roomId) => {

        if (!roomId || typeof roomId !== "string") return;

        const previousRoom = socket.data.roomId;

        if (previousRoom) {
            socket.to(previousRoom).emit("user-left", socket.id);
            socket.leave(previousRoom);
        }

        socket.join(roomId);
        socket.data.roomId = roomId;

        const clients = await io.in(roomId).fetchSockets();

        const otherUsers = clients
            .filter(client => client.id !== socket.id)
            .map(client => client.id);

        socket.emit("room-joined", {
            roomId: roomId,
            users: otherUsers
        });

        socket.to(roomId).emit("user-joined", socket.id);

        console.log(socket.id, "joined room:", roomId);
    });

    // Forward WebRTC offer
    socket.on("offer", ({ roomId, offer }) => {

        if (socket.data.roomId !== roomId) return;

        socket.to(roomId).emit("offer", {
            offer: offer,
            from: socket.id
        });
    });

    // Forward WebRTC answer
    socket.on("answer", ({ roomId, answer }) => {

        if (socket.data.roomId !== roomId) return;

        socket.to(roomId).emit("answer", {
            answer: answer,
            from: socket.id
        });
    });

    // Forward ICE candidates
    socket.on("ice-candidate", ({ roomId, candidate }) => {

        if (socket.data.roomId !== roomId) return;

        socket.to(roomId).emit("ice-candidate", {
            candidate: candidate,
            from: socket.id
        });
    });

    // Leave room
    socket.on("leave-room", () => {

        const roomId = socket.data.roomId;

        if (roomId) {
            socket.to(roomId).emit("user-left", socket.id);
            socket.leave(roomId);

            delete socket.data.roomId;

            console.log(socket.id, "left room:", roomId);
        }
    });

    // Disconnect
    socket.on("disconnect", () => {

        const roomId = socket.data.roomId;

        if (roomId) {
            socket.to(roomId).emit("user-left", socket.id);
        }

        console.log("User disconnected:", socket.id);
    });

});

server.listen(5000, "0.0.0.0", () => {
    console.log("HTTPS server running on port 5000");
});
