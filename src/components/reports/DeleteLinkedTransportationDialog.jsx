import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function DeleteLinkedTransportationDialog({ deletion, onChoose }) {
  const multiple = deletion ? deletion.count > 1 : false;
  return (
    <Dialog
      open={Boolean(deletion)}
      onOpenChange={(open) => {
        if (!open) onChoose(null);
      }}
    >
      <DialogContent
        dir="rtl"
        className="max-w-md max-h-[90vh] overflow-y-auto [&>button]:left-4 [&>button]:right-auto"
      >
        <DialogHeader>
          <DialogTitle>מחיקת הסעה מבקשה</DialogTitle>
          <DialogDescription className="whitespace-pre-wrap text-right">
            {deletion?.message}
          </DialogDescription>
        </DialogHeader>
        {deletion ? (
          <>
            <p className="text-sm">
              {multiple
                ? `לבקשה הזו משויכות ${deletion.count} הסעות. ביטול הבקשה ימחק את כולן, כולל הסעות בתאריכים אחרים. אם תמחק רק את ההסעה הזו, הבקשה תישאר מסומנת כבוצעה.`
                : "זו ההסעה האחרונה של הבקשה. מה לעשות עם הבקשה אחרי מחיקת ההסעה?"}
            </p>
            <div className="flex flex-col gap-2">
              {multiple ? (
                <>
                  <Button variant="destructive" onClick={() => onChoose("cancel_all")}>
                    בטל בקשה ומחק את כל ההסעות
                  </Button>
                  <Button variant="outline" onClick={() => onChoose("single")}>
                    מחק רק הסעה זו
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => onChoose("reopen")}>
                    החזר את הבקשה לממתינות
                  </Button>
                  <Button variant="destructive" onClick={() => onChoose("cancel_all")}>
                    בטל את הבקשה
                  </Button>
                </>
              )}
              <Button variant="ghost" onClick={() => onChoose(null)}>
                חזרה
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
