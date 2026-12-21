import { Link } from "react-router-dom";
import bowlImage from "../assets/movie-bowl.webp";

// A wrong or old address. My Bowls is the way back because it always renders,
// and a signed-out visitor is taken through sign-in on the way to it.
export default function NotFoundPage() {
  return (
    <main className="page-container flex flex-col items-center py-24 text-center">
      <img src={bowlImage} alt="" className="h-32 w-32 object-contain opacity-60 grayscale" />
      <h1 className="mt-5 text-2xl font-semibold text-slate-50">Nothing here</h1>
      <Link to="/bowls" className="btn btn-primary mt-6">My bowls</Link>
    </main>
  );
}
