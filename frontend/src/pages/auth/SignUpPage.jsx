// Routes public sign-up to Client, Supplier or job-applicant (Worker/Engineer) registration.
import { useAuth } from "../../context/AuthContext";
import SignUpForm from "../../components/auth/SignUpForm";
import "./SignUpPage.css";

export default function SignUpPage({ onSignUp, selectedAccountType, onSelectAccountType, onFormProgress }) {
  const auth = useAuth();

  async function handleSignUp(details) {
    if (typeof onSignUp === "function") {
      return await onSignUp(details);
    }
    if (details.type === "Applicant") {
      await auth.registerApplicant(details);
      return {
        message: `Your ${details.position.toLowerCase()} application was received. Your account is pending administrator approval.`,
      };
    }
    if (details.type === "Client") {
      await auth.registerClient(details);
      return {
        message: "Client account submitted. Your registration is pending administrator activation.",
      };
    }
    if (details.type === "Supplier") {
      await auth.registerSupplier(details);
      return {
        message: "Supplier registration submitted. Your account is pending administrator activation.",
      };
    }
    throw new Error("Staff accounts are created directly by WASLA Administration.");
  }

  return (
    <SignUpForm
      onSubmit={handleSignUp}
      selectedAccountType={selectedAccountType}
      onSelectAccountType={onSelectAccountType}
      onFormProgress={onFormProgress}
    />
  );
}
