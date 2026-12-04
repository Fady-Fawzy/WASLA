// Routes public sign-up to account registration or recruitment intake.
import { useAuth } from "../../context/AuthContext";
import SignUpForm from "../../components/auth/SignUpForm";
import { submitJobApplication } from "../../services/domains/jobApplicationService";
import "./SignUpPage.css";

export default function SignUpPage({ onSignUp, selectedAccountType, onSelectAccountType, onFormProgress }) {
  const auth = useAuth();

  async function handleSignUp(details) {
    if (typeof onSignUp === "function") {
      return await onSignUp(details);
    }
    if (details.type === "Applicant") {
      const receipt = await submitJobApplication(details, { mode: auth.mode });
      return { message: auth.isDevPreview
        ? `Preview application #${receipt.id} is ready for admin review in this session. Refreshing clears preview applications.`
        : `Your ${details.position.toLowerCase()} application was received. Reference #${receipt.id}.` };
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
