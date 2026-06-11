"use client";
import { signIn } from "next-auth/react";

export default function LoginPage() {
  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "var(--bg, #070b14)",
      fontFamily: "'Inter', sans-serif",
    }}>
      <div style={{ textAlign: "center", maxWidth: 360, padding: "0 24px" }}>
        <div style={{
          fontFamily: "monospace", fontSize: 28, fontWeight: 700,
          color: "#f0b429", letterSpacing: ".18em",
          textShadow: "0 0 26px rgba(240,180,41,.65)",
          marginBottom: 10,
        }}>B·O·B</div>
        <div style={{ color: "#8b98b3", fontSize: 13, textTransform: "uppercase", letterSpacing: ".14em", marginBottom: 36 }}>
          Business Operating Brain
        </div>
        <button
          onClick={() => signIn("google", { callbackUrl: "/app" })}
          style={{
            display: "inline-flex", alignItems: "center", gap: 10,
            background: "#f0b429", color: "#161203", fontWeight: 700,
            border: "none", borderRadius: 10, padding: "12px 28px",
            fontSize: 15, cursor: "pointer", fontFamily: "inherit",
          }}
        >
          Sign in with Google
        </button>
        <div style={{ marginTop: 24, color: "#5d6a85", fontSize: 12 }}>
          Authorized access only — Lenny&apos;s Drywall Service LLC
        </div>
      </div>
    </div>
  );
}
