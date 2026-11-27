// Provides schema-aligned public Client and Supplier registration connected to WASLA auth state.
import { useAuth } from "../../context/AuthContext";
import SignUpForm from "../../components/auth/SignUpForm";
import "./SignUpPage.css";

export default function SignUpPage({ onSignUp }) {
  const auth = useAuth();

  async function handleSignUp(details) {
    if (typeof onSignUp === "function") {
      return await onSignUp(details);
    }
    if (details.type === "Client") {
      await auth.registerClient(details);
      return {
        message: auth.isDevPreview
          ? "Client account recorded in local development preview (Pending administrator activation)."
          : "Client account created with Pending status awaiting administrator activation.",
      };
    }
    if (details.type === "Supplier") {
      await auth.registerSupplier(details);
      return {
        message: auth.isDevPreview
          ? "Supplier registration recorded in local development preview (Pending administrator activation)."
          : "Supplier registration submitted with Pending status awaiting administrator activation.",
      };
    }
    throw Error("Job applicant registration is unsupported by the approved database schema.");
  }

  return <SignUpForm onSubmit={handleSignUp} />;
}
