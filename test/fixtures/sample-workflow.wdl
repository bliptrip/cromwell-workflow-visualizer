version 1.0

workflow SampleWorkflow {
  input {
    File input_file
    String sample_name
    Int max_cores = 4
  }

  call TaskA { input: input_file = input_file }
  call TaskB { input: input_file = input_file }
  call TaskC { input: 
    file_a = TaskA.output_file,
    file_b = TaskB.output_file
  }

  output {
    File final_output = TaskC.merged_file
    Array[File] intermediate_files = [TaskA.output_file, TaskB.output_file]
  }
}

task TaskA {
  input {
    File input_file
    String output_prefix = "taskA"
  }

  command {
    echo "Processing TaskA" &&
    cat ~{input_file} > ~{output_prefix}_output.txt
  }

  output {
    File output_file = "~{output_prefix}_output.txt"
  }

  runtime {
    docker: "ubuntu:latest"
    memory: "4 GB"
    cpu: "2"
  }
}

task TaskB {
  input {
    File input_file
    String output_prefix = "taskB"
  }

  command {
    echo "Processing TaskB" &&
    cat ~{input_file} > ~{output_prefix}_output.txt
  }

  output {
    File output_file = "~{output_prefix}_output.txt"
  }

  runtime {
    docker: "ubuntu:latest"
    memory: "4 GB"
    cpu: "2"
  }
}

task TaskC {
  input {
    File file_a
    File file_b
    String output_prefix = "taskC"
  }

  command {
    echo "Processing TaskC" &&
    cat ~{file_a} ~{file_b} > ~{output_prefix}_merged.txt
  }

  output {
    File merged_file = "~{output_prefix}_merged.txt"
  }

  runtime {
    docker: "ubuntu:latest"
    memory: "8 GB"
    cpu: "4"
  }
}