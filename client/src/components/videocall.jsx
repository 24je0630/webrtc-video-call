
import { useEffect, useRef, useState } from "react";
import socket from "../socket/socket";

function VideoCall({ roomId }) {
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);

    const localStreamRef = useRef(null);
    const peerConnectionRef = useRef(null);
    const pendingCandidatesRef = useRef([]);

    const [error, setError] = useState("");
    const [cameraStarted, setCameraStarted] = useState(false);

    const ensureLocalStream = async () => {
        if (localStreamRef.current) {
            return localStreamRef.current;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true
        });

        localStreamRef.current = stream;

        if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
        }

        setCameraStarted(true);
        return stream;
    };

    const createPeerConnection = async () => {
        if (peerConnectionRef.current) {
            return peerConnectionRef.current;
        }

        const stream = await ensureLocalStream();

        const turnUrls = (
            import.meta.env.VITE_TURN_URLS || ""
        )
            .split(",")
            .map(url => url.trim())
            .filter(Boolean);

        const iceServers = [
            { urls: "stun:stun.relay.metered.ca:80" },
            ...turnUrls.map(url => ({
                urls: url,
                username: import.meta.env.VITE_TURN_USERNAME,
                credential: import.meta.env.VITE_TURN_CREDENTIAL
            }))
        ];

        const pc = new RTCPeerConnection({
            iceServers,
            iceTransportPolicy: "all"
        });

        peerConnectionRef.current = pc;

        stream.getTracks().forEach(track => {
            pc.addTrack(track, stream);
        });

        pc.onicecandidate = event => {
            if (event.candidate) {
                socket.emit("ice-candidate", {
                    roomId,
                    candidate: event.candidate
                });
            }
        };

        pc.ontrack = event => {
            if (remoteVideoRef.current) {
                remoteVideoRef.current.srcObject = event.streams[0];
            }
        };

        pc.onconnectionstatechange = () => {
            console.log("Connection state:", pc.connectionState);
        };

        pc.oniceconnectionstatechange = () => {
            console.log("ICE state:", pc.iceConnectionState);
        };

        return pc;
    };

    useEffect(() => {
        if (!roomId) {
            setError("Room ID is missing.");
            return;
        }

        const joinRoom = () => {
            console.log("Joining room:", roomId);
            socket.emit("join-room", roomId);
        };

        const handleRoomJoined = async ({ users = [] } = {}) => {
            console.log("Joined room. Existing users:", users);

            // The new user creates the offer if another user exists.
            if (users.length === 0) return;

            try {
                const pc = await createPeerConnection();

                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);

                socket.emit("offer", {
                    roomId,
                    offer
                });
            } catch (err) {
                console.error("Offer creation error:", err);
                setError("Unable to create connection.");
            }
        };

        const handleOffer = async payload => {
            try {
                const offer = payload.offer || payload;

                const pc = await createPeerConnection();

                await pc.setRemoteDescription(
                    new RTCSessionDescription(offer)
                );

                for (const candidate of pendingCandidatesRef.current) {
                    await pc.addIceCandidate(
                        new RTCIceCandidate(candidate)
                    );
                }

                pendingCandidatesRef.current = [];

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);

                socket.emit("answer", {
                    roomId,
                    answer
                });
            } catch (err) {
                console.error("Offer handling error:", err);
                setError("Unable to process offer.");
            }
        };

        const handleAnswer = async payload => {
            try {
                const answer = payload.answer || payload;
                const pc = peerConnectionRef.current;

                if (pc && pc.signalingState === "have-local-offer") {
                    await pc.setRemoteDescription(
                        new RTCSessionDescription(answer)
                    );

                    for (const candidate of pendingCandidatesRef.current) {
                        await pc.addIceCandidate(
                            new RTCIceCandidate(candidate)
                        );
                    }

                    pendingCandidatesRef.current = [];
                }
            } catch (err) {
                console.error("Answer handling error:", err);
            }
        };

        const handleIceCandidate = async payload => {
            try {
                const candidate = payload.candidate || payload;
                const pc = peerConnectionRef.current;

                if (pc && pc.remoteDescription) {
                    await pc.addIceCandidate(
                        new RTCIceCandidate(candidate)
                    );
                } else {
                    pendingCandidatesRef.current.push(candidate);
                }
            } catch (err) {
                console.error("ICE candidate error:", err);
            }
        };

        const handleUserLeft = () => {
            peerConnectionRef.current?.close();
            peerConnectionRef.current = null;
            pendingCandidatesRef.current = [];

            if (remoteVideoRef.current) {
                remoteVideoRef.current.srcObject = null;
            }
        };

        socket.on("connect", joinRoom);
        socket.on("room-joined", handleRoomJoined);
        socket.on("offer", handleOffer);
        socket.on("answer", handleAnswer);
        socket.on("ice-candidate", handleIceCandidate);
        socket.on("user-left", handleUserLeft);

        if (socket.connected) {
            joinRoom();
        }

        return () => {
            socket.off("connect", joinRoom);
            socket.off("room-joined", handleRoomJoined);
            socket.off("offer", handleOffer);
            socket.off("answer", handleAnswer);
            socket.off("ice-candidate", handleIceCandidate);
            socket.off("user-left", handleUserLeft);

            socket.emit("leave-room", roomId);

            peerConnectionRef.current?.close();
            peerConnectionRef.current = null;

            localStreamRef.current?.getTracks().forEach(track => {
                track.stop();
            });

            localStreamRef.current = null;
            pendingCandidatesRef.current = [];
        };
    }, [roomId]);

    const startCamera = async () => {
        try {
            await ensureLocalStream();
            setError("");
        } catch (err) {
            console.error(err);
            setError("Unable to access camera or microphone.");
        }
    };

    return (
        <div>
            <h2>Video Call</h2>

            <p>Room ID: {roomId}</p>

            <button onClick={startCamera} disabled={cameraStarted}>
                {cameraStarted ? "Camera Started" : "Start Camera"}
            </button>

            {error && <p style={{ color: "red" }}>{error}</p>}

            <div>
                <h3>Your Video</h3>
                <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    width="400"
                />
            </div>

            <div>
                <h3>Remote Video</h3>
                <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    width="400"
                />
            </div>
        </div>
    );
}

export default VideoCall;
