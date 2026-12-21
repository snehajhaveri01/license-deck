import ApplicationForm from "./application-form";

export default function ApplyPage() { return <ApplicationForm enabled={process.env.APPLICATION_SUBMISSION_ENABLED === "true"} />; }
