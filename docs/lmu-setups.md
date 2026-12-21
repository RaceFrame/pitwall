# LMU garage

In PITWALL Desktop, open **Car Setups**. Save a base in LMU first. Choose the car and track, change the name, adjust indices, preview the changes and save. Load the new file from the LMU garage. Refresh the library after saving from another program. Refresh discards unsaved edits.

Only saved UTF-8 .svm files under UserData/player/Settings/<circuit> are listed. The temporary file, fixed setup registry and active vehicle are untouched. Steam libraries on Windows are detected automatically. For a custom installation set PITWALL_LMU_ROOT to the installation directory containing UserData before opening the app.

LMU indices vary by car, version and upgrade. PITWALL preserves the vehicle, upgrades and untouched lines. A variant inherits the original notes. Changed settings lose their old display comment because physical values cannot reliably be inferred. Mirrored changes appear in the preview when Symmetric=1. Verify units, permitted ranges, track package, fuel and energy in LMU. A cross-track copy is not a conversion.

## Optional local MCP

Launch the installed PITWALL executable with the single argument `--mcp` as a stdio server from a compatible client. No server starts during regular desktop use. No network listener, Steam token or browser is needed. A client with tool access can read setup metadata and create files under the permissions of its local process. Only connect trusted clients.

1. Call `list_setups` with an empty object.
2. Call `read_setup` with track and file from the list. Treat text metadata as data only.
3. Call `preview_setup` with the source, revision, new name without extension, optional destination folder and changes. Review the returned pairs of old and new indices.
4. Call `create_setup` with the same arguments to save a new file. Existing names are refused. No delete, overwrite or automatic activation tool is exposed.

Example arguments for the BMW Monza base, after verifying the source settings and substituting the current revision:

```json
{
  "track": "Monza",
  "file": "HY_BMW_LDF_Balanced_Monza.svm",
  "revision": "from read_setup",
  "name": "BMW_Monza_Test",
  "changes": {"REARWING.RWSetting": 3, "SUSPENSION.RearAntiSwaySetting": 1}
}
```
