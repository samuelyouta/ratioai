import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { eventForPath } from "@/lib/analyticsEvents";
import { trackEvent } from "@/lib/mixpanel";

/** Sends a Mixpanel event whenever the route changes. */
const ProductAnalytics = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const event = eventForPath(pathname);
    if (event) trackEvent(event.name, event.props);
  }, [pathname]);

  return null;
};

export default ProductAnalytics;
