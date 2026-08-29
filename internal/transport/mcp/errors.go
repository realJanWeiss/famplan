package mcptransport

type authenticationError struct{}

func (*authenticationError) Error() string { return "authentication required" }
