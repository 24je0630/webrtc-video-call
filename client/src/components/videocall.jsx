
import { useEffect, useRef, useState } from "react";
import socket from "../socket/socket";

function VideoCall({ roomId }) {
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);

    const peerConnectionRef = useRef(null);
    const localStreamRef = useRef(null);
    const remotePeerIdRef = useRef(null);

    const pendingPeersRef = useRef(new Set());
    const offeredPeersRef = useRef(new Set());
    const pendingIceCandidatesRef = useRef([]);

    const [cameraStarted, setCameraStarted] = useState(false);
    const [micOn, setMicOn] = useState(true);
    const [cameraOn, setCameraOn] = useState(true);
    const [callStatus, setCallStatus] = useState("Not started");

    // Add your regenerated Metered TURN servers here for reliable
    // connections across different networks.
    const iceServers = {
        iceServers: [
            { urls: "stun:stun.relay.metered.ca:80" },
        ],
    };

    const createPeerConnection = (peerId) => {
        if (peerConnectionRef.current) {
            peerConnectionRef.current.close();
        }

        remotePeerIdRef.current = peerId;
        pendingIceCandidatesRef.current = [];

        const pc = new RTCPeerConnection(iceServers);
        peerConnectionRef.current = pc;

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                pc.addTrack(track, localStreamRef.current);
            });
        }

        pc.ontrack = (event) => {
            if (remoteVideoRef.current && event.streams[0]) {
                remoteVideoRef.current.srcObject = event.streams[0];
            }
            setCallStatus("Connected");
        };

        pc.onicecandidate = (event) => {
            if (event.candidate && remotePeerIdRef.current) {
                socket.emit("ice-candidate", {
                    roomId,
                    target: remotePeerIdRef.current,
                    candidate: event.candidate,
                });
            }
        };

        pc.onconnectionstatechange = () => {
            console.log("Peer connection:", pc.connectionState);

            if (pc.connectionState === "failed") {
                setCallStatus("Connection failed. Check TURN configuration.");
            } else if (pc.connectionState === "disconnected") {
                setCallStatus("Peer disconnected");
            }
        };

        return pc;
    };

    const makeOffer = async (peerId) => {
        if (!localStreamRef.current || offeredPeersRef.current.has(peerId)) {
            return;
        }

        try {
            offeredPeersRef.current.add(peerId);

            const pc = createPeerConnection(peerId);

            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);

            socket.emit("offer", {
                roomId,
                target: peerId,
                offer: pc.localDescription,
            });

            setCallStatus("Calling...");
        } catch (error) {
            console.error("Offer error:", error);
            offeredPeersRef.current.delete(peerId);
            setCallStatus("Unable to create offer");
        }
    };

    const startCamera = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: true,
            });

            localStreamRef.current = stream;

            if (localVideoRef.current) {
                localVideoRef.current.srcObject = stream;
            }

            setCameraStarted(true);
            setMicOn(true);
            setCameraOn(true);
            setCallStatus("Camera and microphone ready");

            // Send offers to users who joined before the camera started.
            for (const peerId of pendingPeersRef.current) {
                await makeOffer(peerId);
            }
        } catch (error) {
            console.error("Camera error name:", error.name);
            console.error("Camera error message:", error.message);
            console.error("Full camera error:", error);

            alert(`${error.name}: ${error.message}`);
            setCallStatus("Unable to access camera or microphone");
        }
    };

    useEffect(() => {
        const handleUserJoined = (userId) => {
            console.log("User joined:", userId);

            pendingPeersRef.current.add(userId);

            if (localStreamRef.current) {
                makeOffer(userId);
            }
        };

        const handleOffer = async ({ offer, from }) => {
            try {
                if (!localStreamRef.current) {
                    console.error("Local camera is not started yet.");
                    return;
                }

                const pc = createPeerConnection(from);

                await pc.setRemoteDescription(
                    new RTCSessionDescription(offer)
                );

                // Add ICE candidates received before the offer was processed.
                for (const candidate of pendingIceCandidatesRef.current) {
                    await pc.addIceCandidate(
                        new RTCIceCandidate(candidate)
                    );
                }
                pendingIceCandidatesRef.current = [];

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);

                socket.emit("answer", {
                    roomId,
                    target: from,
                    answer: pc.localDescription,
                });

                setCallStatus("Answer sent");
            } catch (error) {
                console.error("Offer processing error:", error);
                setCallStatus("Unable to process offer");
            }
        };

        const handleAnswer = async ({ answer, from }) => {
            try {
                const pc = peerConnectionRef.current;

                if (!pc || from !== remotePeerIdRef.current) return;

                await pc.setRemoteDescription(
                    new RTCSessionDescription(answer)
                );

                for (const candidate of pendingIceCandidatesRef.current) {
                    await pc.addIceCandidate(
                        new RTCIceCandidate(candidate)
                    );
                }
                pendingIceCandidatesRef.current = [];

                setCallStatus("Answer received");
            } catch (error) {
                console.error("Answer processing error:", error);
            }
        };

        const handleIceCandidate = async ({ candidate, from }) => {
            try {
                if (from !== remotePeerIdRef.current) return;

                const pc = peerConnectionRef.current;

                if (!pc || !pc.remoteDescription) {
                    pendingIceCandidatesRef.current.push(candidate);
                    return;
                }

                await pc.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            } catch (error) {
                console.error("ICE candidate error:", error);
            }
        };

        const handleUserLeft = (userId) => {
            console.log("User left:", userId);

            pendingPeersRef.current.delete(userId);
            offeredPeersRef.current.delete(userId);

            if (remotePeerIdRef.current === userId) {
                peerConnectionRef.current?.close();
                peerConnectionRef.current = null;
                remotePeerIdRef.current = null;

                if (remoteVideoRef.current) {
                    remoteVideoRef.current.srcObject = null;
                }

                setCallStatus("Other user left");
            }
        };

        socket.on("user-joined", handleUserJoined);
        socket.on("offer", handleOffer);
        socket.on("answer", handleAnswer);
        socket.on("ice-candidate", handleIceCandidate);
        socket.on("user-left", handleUserLeft);

        return () => {
            socket.off("user-joined", handleUserJoined);
            socket.off("offer", handleOffer);
            socket.off("answer", handleAnswer);
            socket.off("ice-candidate", handleIceCandidate);
            socket.off("user-left", handleUserLeft);
        };
    }, [roomId]);

    const toggleMic = () => {
        const stream = localStreamRef.current;
        if (!stream) return;

        const newState = !micOn;
        stream.getAudioTracks().forEach((track) => {
            track.enabled = newState;
        });

        setMicOn(newState);
    };

    const toggleCamera = () => {
        const stream = localStreamRef.current;
        if (!stream) return;

        const newState = !cameraOn;
        stream.getVideoTracks().forEach((track) => {
            track.enabled = newState;
        });

        setCameraOn(newState);
    };

    const endCall = () => {
        peerConnectionRef.current?.close();
        peerConnectionRef.current = null;
        remotePeerIdRef.current = null;

        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                track.stop();
            });
            localStreamRef.current = null;
        }

        if (localVideoRef.current) {
            localVideoRef.current.srcObject = null;
        }

        if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = null;
        }

        pendingPeersRef.current.clear();
        offeredPeersRef.current.clear();
        pendingIceCandidatesRef.current = [];

        setCameraStarted(false);
        setMicOn(true);
        setCameraOn(true);
        setCallStatus("Call ended");
    };

    useEffect(() => {
        return () => {
            peerConnectionRef.current?.close();

            localStreamRef.current?.getTracks().forEach((track) => {
                track.stop();
            });
        };
    }, []);

    return (
        <div>
            <h2>Video Call</h2>
            <p>Room ID: {roomId}</p>
            <p>Status: {callStatus}</p>

            {!cameraStarted ? (
                <button onClick={startCamera}>Start Camera</button>
            ) : (
                <>
                    <h3>Your Video</h3>
                    <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        style={{ width: "300px" }}
                    />

                    <h3>Remote Video</h3>
                    <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        style={{ width: "300px" }}
                    />

                    <div>
                        <button onClick={toggleMic}>
                            {micOn ? "Mute" : "Unmute"}
                        </button>

                        <button onClick={toggleCamera}>
                            {cameraOn ? "Turn Camera Off" : "Turn Camera On"}
                        </button>

                        <button onClick={endCall}>End Call</button>
                    </div>
                </>
            )}
        </div>
    );
}

export default VideoCall;
