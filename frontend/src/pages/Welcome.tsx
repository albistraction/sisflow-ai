import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

/** Right after login: go straight to the app. A screen that only says "welcome" costs a click and says nothing. */
const Welcome = () => {
  const navigate = useNavigate();
  useEffect(() => { navigate("/app", { replace: true }); }, [navigate]);
  return <div className="min-h-svh bg-background" aria-busy="true" />;
};

export default Welcome;
