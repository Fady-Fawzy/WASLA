// Provides the workspace sign-in form connected to WASLA auth state and role routing.
import { useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { canAccountAuthenticate, ROLE_ROUTES } from "../../services/schema/waslaSchema";
import LoginForm from "../../components/auth/LoginForm";

function SignInPage({ onSignIn, onForgotPassword }) {
  const auth = useAuth();
  const navigate = useNavigate();

  async function handleSignIn(credentials) {
    if (typeof onSignIn === "function") {
      return await onSignIn(credentials);
    }
    const result = await auth.signIn(credentials);
    const user = result?.user;
    if (!canAccountAuthenticate(user)) {
      throw Error(`Account status is ${user?.accStatus ?? "Pending"}. Only Active accounts can access operational dashboards.`);
    }
    const target = ROLE_ROUTES[user.role];
    if (!target) {
      throw Error("Authenticated user does not resolve to an approved WASLA subtype role.");
    }
    navigate(target);
    return result;
  }

  async function handleForgotPassword(email) {
    if (typeof onForgotPassword === "function") {
      return await onForgotPassword(email);
    }
    return await auth.requestPasswordRecovery(email);
  }

  return (
    <LoginForm
      onSubmit={handleSignIn}
      onForgotPassword={handleForgotPassword}
      sessionError={auth.error}
      isDevPreview={auth.isDevPreview}
    />
  );
}

export default SignInPage;
