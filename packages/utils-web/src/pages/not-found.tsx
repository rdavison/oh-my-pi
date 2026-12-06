import { Link } from "../lib/router";

export function NotFound() {
	return (
		<div className="not-found">
			<p className="eyebrow">404</p>
			<h1>This utility does not exist.</h1>
			<p className="page-lede" style={{ margin: "12px auto 24px" }}>
				The page you asked for is not part of this local copy of Ahh Utils.
			</p>
			<Link to="/" className="btn btn-primary">
				Back to all tools
			</Link>
		</div>
	);
}
