export function DemoBanner() {
  return (
    <div className="bg-slate-900 px-4 py-2 text-center text-xs text-slate-50 sm:text-sm">
      Demo with sample data saved in this browser. Payments are simulated and nothing here is legally valid.{" "}
      <button
        type="button"
        className="font-semibold underline"
        onClick={async () => {
          const { resetDemo } = await import("../demo/backend");
          resetDemo();
          window.location.reload();
        }}
      >
        Reset
      </button>
      {" · "}
      <a className="font-semibold underline" href="https://github.com/kaushal0107/enotary">
        Source code
      </a>
    </div>
  );
}
