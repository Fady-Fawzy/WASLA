// Provides the workspace sign-in form connected to WASLA auth state, safe redirects and status screens.
import { useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { resolvePostSignInTarget } from "../../routes/routeAccess";
import LoginForm from "../../components/auth/LoginForm";

function SignInPage({ onSignIn, onForgotPassword, demoEmailRequest, onFormProgress }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawReturnTo = searchParams.get("redirect");

  async function handleSignIn(credentials) {
    if (typeof onSignIn === "function") {
      return await onSignIn(credentials);
    }

    let result;
    try {
      result = await auth.signIn(credentials);
    } catch (error) {
      if (error?.accountStatus === "Pending") {
        navigate("/account/pending");
        return null;
      }
      if (error?.accountStatus === "Inactive") {
        navigate("/account/inactive");
        return null;
      }
      throw error;
    }

    const user = result?.user;
    const target = resolvePostSignInTarget(user, rawReturnTo);
    if (!target) {
      throw new Error("Your account does not have an assigned WASLA workspace role.");
    }
    navigate(target, { replace: Boolean(rawReturnTo) });
    return result;
  }

  return (
    <LoginForm
      onSubmit={handleSignIn}
      onForgotPassword={typeof onForgotPassword === "function" ? onForgotPassword : undefined}
      sessionError={auth.error}
      demoEmailRequest={demoEmailRequest}
      onFormProgress={onFormProgress}
    />
  );
}

export default SignInPage;
