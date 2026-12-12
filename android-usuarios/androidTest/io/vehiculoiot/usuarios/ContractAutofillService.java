package io.vehiculoiot.usuarios;

import android.app.PendingIntent;
import android.app.assist.AssistStructure;
import android.content.Intent;
import android.os.CancellationSignal;
import android.service.autofill.*;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillManager;
import android.widget.RemoteViews;
import java.util.Arrays;

/** Solo en la APK de pruebas: entrega datos ficticios a través del sistema Android real. */
public final class ContractAutofillService extends AutofillService {
    private AutofillId email,password;
    @Override public void onFillRequest(FillRequest request,CancellationSignal signal,FillCallback callback) {
        email=null;password=null;
        AssistStructure structure=request.getFillContexts().get(request.getFillContexts().size()-1).getStructure();
        for(int i=0;i<structure.getWindowNodeCount();i++) inspect(structure.getWindowNodeAt(i).getRootViewNode());
        if(email==null || password==null) { callback.onFailure("El servicio no recibió ambos campos de acceso");return; }
        Intent intent=new Intent(this,ContractAuthenticationActivity.class)
                .putExtra("email",email).putExtra("password",password);
        PendingIntent auth=PendingIntent.getActivity(this,17,intent,PendingIntent.FLAG_CANCEL_CURRENT|PendingIntent.FLAG_MUTABLE);
        RemoteViews presentation=new RemoteViews("android",android.R.layout.simple_list_item_1);
        presentation.setTextViewText(android.R.id.text1,"QA autofill: seleccionar acceso");
        Dataset locked=new Dataset.Builder(presentation).setValue(email,null).setValue(password,null)
                .setAuthentication(auth.getIntentSender()).build();
        callback.onSuccess(new FillResponse.Builder().addDataset(locked).build());
    }
    private void inspect(AssistStructure.ViewNode node) {
        String[] hints=node.getAutofillHints();
        if(hints!=null && node.getAutofillType()==android.view.View.AUTOFILL_TYPE_TEXT && node.isEnabled()) {
            if(Arrays.asList(hints).contains("username")) email=node.getAutofillId();
            if(Arrays.asList(hints).contains("password")) password=node.getAutofillId();
            android.util.Log.i("AutofillContract","field="+node.getIdEntry()+" hints="+Arrays.toString(hints)+" id="+node.getAutofillId()+" inputType="+node.getInputType());
        }
        for(int i=0;i<node.getChildCount();i++) inspect(node.getChildAt(i));
    }
    @Override public void onSaveRequest(SaveRequest request,SaveCallback callback) { callback.onSuccess(); }
}
