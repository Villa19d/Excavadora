package io.vehiculoiot.usuarios;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.service.autofill.Dataset;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.Button;
import android.widget.RemoteViews;

/** Simula únicamente la pantalla de autorización de un proveedor con credenciales ficticias. */
public final class ContractAuthenticationActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Button accept=new Button(this);accept.setText("QA: completar ambos campos");setContentView(accept);
        accept.setOnClickListener(view -> {
            AutofillId email=getIntent().getParcelableExtra("email"),password=getIntent().getParcelableExtra("password");
            RemoteViews label=new RemoteViews("android",android.R.layout.simple_list_item_1);
            label.setTextViewText(android.R.id.text1,"Credencial ficticia QA");
            Dataset data=new Dataset.Builder(label).setValue(email,AutofillValue.forText("autofill@example.test"))
                    .setValue(password,AutofillValue.forText("autofill-test-only")).build();
            setResult(RESULT_OK,new Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT,data));finish();
        });
    }
}
