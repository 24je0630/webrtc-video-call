
import { useEffect, useRef, useState } from "react";
import socket from "../socket/socket";

function VideoCall({ roomId }) {
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);
    const peerConnectionRef = useRef(null);
    const localStreamRef = useRef(null);

    const [cameraStarted, setCameraStarted] = useState(false);
    const [micOn, setMicOn] = useState(true);
    const [cameraOn, setCameraOn] = useState(true);
    const [callStatus, setCallStatus] = useState("Not started");

    const iceServers = {
        iceServers: [
            { urls: "stun:stun.relay.metered.ca:80" },
            // Add your regenerated Metered TURN credentials here.
        ],
    };

    const startCamera = async () => {
        try {
            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error(
                    "Camera API unavailable. Open the site using HTTPS."
                );
            }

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
        } catch (error) {
            console.error("Camera error name:", error.name);
            console.error("Camera error message:", error.message);
            console.error("Full camera error:", error);

            alert(`${error.name || "Camera Error"}: ${error.message}`);

            setCallStatus("Unable to access camera or microphone");
        }
    };

    const createPeerConnection = () => {
        const pc = new RTCPeerConnection(iceServers);

        peerConnectionRef.current = pc;

        pc.ontrack = (event) => {
            if (remoteVideoRef.current) {
                remoteVideoRef.current.srcObject = event.streams[0];
            }
        };

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit("ice-candidate", {
                    candidate: event.candidate,
                    roomId,
                });
            }
        };

        return pc;
    };

    const makeOffer = async (targetId) => {
        try {
            if (!localStreamRef.current) return;

            const pc = createPeerConnection();

            localStreamRef.current.getTracks().forEach((track) => {
                pc.addTrack(track, localStreamRef.current);
            });

            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);

            socket.emit("offer", {
                offer,
                target: targetId,
            });
        } catch (error) {
            console.error("Offer error:", error);
        }
    };

    useEffect(() => {
        const handleUserJoined = (userId) => {
            console.log("New user joined:", userId);
            makeOffer(userId);
        };

        const handleOffer = async ({ offer, from }) => {
            try {
                if (!localStreamRef.current) return;

                const pc = createPeerConnection();

                localStreamRef.current.getTracks().forEach((track) => {
                    pc.addTrack(track, localStreamRef.current);
                });

                await pc.setRemoteDescription(
                    new RTCSessionDescription(offer)
                );

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);

                socket.emit("answer", {
                    answer,
                    target: from,
                });
            } catch (error) {
                console.error("Answer error:", error);
            }
        };

        const handleAnswer = async ({ answer }) => {
            try {
                if (peerConnectionRef.current) {
                    await peerConnectionRef.current.setRemoteDescription(
                        new RTCSessionDescription(answer)
                    );
                }
            } catch (error) {
                console.error("Answer handling error:", error);
            }
        };

        const handleIceCandidate = async ({ candidate }) => {
            try {
                if (
                    candidate &&
                    peerConnectionRef.current?.remoteDescription
                ) {
                    await peerConnectionRef.current.addIceCandidate(
                        new RTCIceCandidate(candidate)
                    );
                }
            } catch (error) {
                console.error("ICE candidate error:", error);
            }
        };

        socket.on("user-joined", handleUserJoined);
        socket.on("offer", handleOffer);
        socket.on("answer", handleAnswer);
        socket.on("ice-candidate", handleIceCandidate);

        return () => {
            socket.off("user-joined", handleUserJoined);
            socket.off("offer", handleOffer);
            socket.off("answer", handleAnswer);
            socket.off("ice-candidate", handleIceCandidate);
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
        if (peerConnectionRef.current) {
            peerConnectionRef.current.close();
            peerConnectionRef.current = null;
        }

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

        setCameraStarted(false);
        setMicOn(true);
        setCameraOn(true);
        setCallStatus("Call ended");
    };

    useEffect(() => {
        return () => {
            if (peerConnectionRef.current) {
                peerConnectionRef.current.close();
            }

            if (localStreamRef.current) {
                localStreamRef.current.getTracks().forEach((track) => {
                    track.stop();
                });
            }
        };
    }, []);

    return (
        <div>
            <h2>Video Call</h2>
            <p>Room ID: {roomId}</p>
            <p>{callStatus}</p>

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

                        <button onClick={endCall}>
                            End Call
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}

export default VideoCall;
